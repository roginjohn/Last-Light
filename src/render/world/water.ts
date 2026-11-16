import * as THREE from 'three';
import type { WorldMap } from '../../world';

/** Metres per texel of a body's baked depth texture. */
const TEXEL = 0.5;
/** The texture stores depth / this in 0..1. */
const DEPTH_RANGE = 3;
const FISH = 7;

export interface WaterView {
  /** Advances the waves and the fish (render time, seconds). */
  update(dt: number): void;
  dispose(): void;
}

const HEADER_V = /* glsl */ `
uniform sampler2D uDepth;
uniform vec4 uRect;
uniform float uTime;
uniform float uWave;
varying vec2 vWaterUv;
`;
const HEADER_F = /* glsl */ `
uniform sampler2D uDepth;
uniform float uTime;
uniform float uWave;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec4 uRect;
varying vec2 vWaterUv;
`;

/** The water material (B26): the standard lit material (light, fog, shadows) with depth tint, shore foam and waves from the depth texture. */
function waterMaterial(
  depth: THREE.Texture,
  rect: THREE.Vector4,
  time: THREE.IUniform<number>,
  waves: boolean,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 0, transparent: true, depthWrite: false });
  const uniforms = {
    uDepth: { value: depth },
    uRect: { value: rect },
    uTime: time,
    uWave: { value: waves ? 1 : 0 },
    uShallow: { value: new THREE.Color('#6fa9a8') },
    uDeep: { value: new THREE.Color('#2f5f7c') },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEADER_V}`).replace(
      '#include <begin_vertex>',
      /* glsl */ `vec3 transformed = position;
        vec4 wWorld = modelMatrix * vec4(position, 1.0);
        vWaterUv = (wWorld.xz - uRect.xy) / uRect.zw;
        float wDepth = texture2D(uDepth, vWaterUv).r * ${DEPTH_RANGE.toFixed(1)};
        transformed.y += uWave * smoothstep(0.15, 0.8, wDepth) *
          (sin(wWorld.x * 0.7 + uTime * 1.1) * 0.035 + sin(wWorld.z * 0.9 + uTime * 1.6) * 0.025);`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEADER_F}`).replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
      float wd = texture2D(uDepth, vWaterUv).r * ${DEPTH_RANGE.toFixed(1)};
      if (wd < 0.01) discard;
      vec3 wc = mix(uShallow, uDeep, smoothstep(0.0, 2.2, wd));
      vec2 wm = vWaterUv * uRect.zw;
      float ripple = sin(wm.x * 1.7 + uTime * 0.9) * sin(wm.y * 2.1 - uTime * 0.7);
      wc += uWave * 0.018 * smoothstep(0.82, 1.0, ripple);
      float edge = 0.22 + 0.06 * sin(uTime * 1.3 + wm.x * 0.8 + wm.y * 0.6);
      float foam = 1.0 - smoothstep(0.03, edge, wd);
      diffuseColor.rgb = mix(wc, vec3(0.92, 0.95, 0.92), foam * 0.8);
      diffuseColor.a = mix(0.5, 0.9, smoothstep(0.0, 1.2, wd));`,
    );
  };
  m.customProgramCacheKey = () => (waves ? 'water' : 'water-flat');
  return m;
}

/**
 * The map's water as drawn (B26, BUILD_PLAN §5.15): a lit surface per lake and river at its level,
 * tinted by depth (light in the shallows, dark in the middle), with foam at the shore and gentle
 * waves (flat on the Low tier), from a depth texture baked from the depth query. Fish shadows swim
 * in Mirror Lake's deep water. No reflections.
 */
export function createWater(scene: THREE.Scene, map: WorldMap, waves: boolean): WaterView {
  const root = new THREE.Group();
  root.name = 'water';
  scene.add(root);
  const time: THREE.IUniform<number> = { value: 0 };
  const owned: { dispose(): void }[] = [];
  for (const body of map.water.list) {
    const b = body.bounds;
    const w = b.maxX - b.minX,
      h = b.maxZ - b.minZ;
    const nx = Math.max(2, Math.ceil(w / TEXEL)),
      nz = Math.max(2, Math.ceil(h / TEXEL));
    const data = new Uint8Array(nx * nz * 4);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = b.minX + ((i + 0.5) / nx) * w,
          z = b.minZ + ((j + 0.5) / nz) * h;
        const inside = map.water.bodyAt(x, z) === body;
        const d = inside ? Math.min(1, map.depthAt(x, z) / DEPTH_RANGE) : 0;
        data[(j * nx + i) * 4] = Math.round(d * 255);
        data[(j * nx + i) * 4 + 3] = 255;
      }
    const tex = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    // Waves need vertices to move; flat water (Low) is one quad.
    const geo = new THREE.PlaneGeometry(w, h, waves ? Math.ceil(w / 2) : 1, waves ? Math.ceil(h / 2) : 1).rotateX(-Math.PI / 2);
    const mat = waterMaterial(tex, new THREE.Vector4(b.minX, b.minZ, w, h), time, waves);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(b.minX + w / 2, body.level, b.minZ + h / 2);
    mesh.renderOrder = 2; // after the ground and anything under the surface
    mesh.receiveShadow = true;
    mesh.name = `water:${body.id}`;
    root.add(mesh);
    owned.push(geo, mat, tex);
  }

  // Fish shadows in the deepest water of the first lake (Mirror Lake): dark ovals circling slowly.
  const lake = map.water.list.find((x) => x.kind === 'lake');
  const fishMat = new THREE.MeshBasicMaterial({ color: '#1d3442', transparent: true, opacity: 0.35, depthWrite: false });
  const fishGeo = new THREE.CircleGeometry(0.28, 10).rotateX(-Math.PI / 2).scale(1, 1, 2.4);
  const fish = new THREE.InstancedMesh(fishGeo, fishMat, FISH);
  fish.frustumCulled = false;
  fish.renderOrder = 1;
  owned.push(fishGeo, fishMat);
  const swim: { cx: number; cz: number; r: number; speed: number; phase: number }[] = [];
  if (lake) {
    const cx = (lake.bounds.minX + lake.bounds.maxX) / 2,
      cz = (lake.bounds.minZ + lake.bounds.maxZ) / 2;
    for (let i = 0; i < FISH; i++)
      swim.push({
        cx: cx + Math.sin(i * 2.1) * 4,
        cz: cz + Math.cos(i * 1.7) * 2.5,
        r: 1.5 + (i % 3),
        speed: 0.25 + (i % 4) * 0.08,
        phase: i * 0.9,
      });
    root.add(fish);
  }
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    p = new THREE.Vector3(),
    one = new THREE.Vector3(1, 1, 1),
    up = new THREE.Vector3(0, 1, 0);

  return {
    update(dt) {
      time.value += dt;
      if (!lake) return;
      swim.forEach((f, i) => {
        const a = f.phase + time.value * f.speed;
        p.set(f.cx + Math.cos(a) * f.r, lake.level - 0.45, f.cz + Math.sin(a) * f.r * 0.7);
        q.setFromAxisAngle(up, -a);
        fish.setMatrixAt(i, m4.compose(p, q, one));
      });
      fish.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
