import * as THREE from 'three';
import { dawnness, nightness, type GradeWeather } from './grade';
import { LOOK } from './looks';
import type { LookSwitches } from './quality';

/**
 * Atmosphere (B66), loaded lazily on tiers that use it (never on Low):
 * - **dawn mist**: a few large soft planes low over the ground around the camera, thick at dawn and
 *   on fog days, gone otherwise (hidden, so no draw).
 * - **particles**: one point cloud that wraps around the camera (no per-particle CPU work): fireflies
 *   at night, drifting leaves and dust by day, embers in heat and smoke. Fireflies pulse slowly
 *   (well under 1 Hz) and hold steady with reduced flashing.
 * - **light shafts** (High): faint sheets of light slanting down the sun's direction at golden hours
 *   and on misty mornings.
 * Everything moves on LOOK.llTime, which look-dev freezes, so goldens hold still. Picture only.
 */
export interface AtmosphereFrame {
  hour: number;
  weather: GradeWeather;
  smoke: boolean;
  focus: THREE.Vector3;
  /** Direction toward the sun (normalised). */
  sunDir: THREE.Vector3;
  fog: THREE.Color;
  /** Comfort flash scale (reduced flashing < 1). */
  flash: number;
  /** Drawing-buffer height in pixels and the camera's vertical field of view in degrees (particle size). */
  viewHeight: number;
  fov: number;
}

export interface Atmosphere {
  update(f: AtmosphereFrame): void;
  /** Debug and tests: what is showing. */
  readonly state: { mist: number; motes: string; shafts: number; pulse: number };
  dispose(): void;
}

const MIST_SIZE = 44;
/**
 * Mist layers by count (quality.look.mist): height over the ground and opacity at full mist. Two
 * layers (Medium) are thicker each, so the mist reads about as dense with half the fill.
 */
const MIST_LAYERS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [
    [0.4, 0.24],
    [1.3, 0.19],
  ],
  4: [
    [0.25, 0.16],
    [0.7, 0.135],
    [1.2, 0.11],
    [1.8, 0.085],
  ],
};
/** Below this the mist is too faint to see, so its planes are hidden and cost no draws or fill. */
const MIST_MIN = 0.12;

const MIST_VERTEX = /* glsl */ `
varying vec2 vWorld;
varying vec2 vLocal;
void main() {
  vLocal = position.xz;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const NOISE = /* glsl */ `
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}`;

const MIST_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
uniform float uSeed;
varying vec2 vWorld;
varying vec2 vLocal;
${NOISE}
void main() {
  vec2 p = vWorld * 0.08 + vec2(uTime * 0.03, uTime * 0.012) + uSeed;
  float n = noise2(p) * 0.65 + noise2(p * 2.3 + 7.1) * 0.35;
  float edge = 1.0 - smoothstep(0.25, 0.5, length(vLocal) / ${MIST_SIZE.toFixed(1)});
  gl_FragColor = vec4(uColor, uAlpha * edge * (0.45 + 0.55 * smoothstep(0.2, 0.85, n)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const MOTE_VERTEX = /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uFocus;
uniform float uTime;
uniform float uScale;
uniform float uSize;
uniform vec3 uDrift;
uniform float uSwirl;
uniform float uPulse;
uniform float uLow;
varying float vFade;
const vec3 BOX = vec3(32.0, 7.0, 32.0);
void main() {
  vec3 base = aSeed.xyz * BOX;
  vec3 p = base + uDrift * uTime * (0.6 + aSeed.w);
  p.x += sin(uTime * 0.7 + aSeed.w * 40.0) * uSwirl;
  p.z += cos(uTime * 0.5 + aSeed.w * 31.0) * uSwirl;
  // Wrap around the camera's focus: the cloud always surrounds the view.
  vec3 rel = mod(p - uFocus + BOX * 0.5, BOX) - BOX * 0.5;
  vec3 world = uFocus + rel;
  world.y = uFocus.y + uLow + mod(p.y, BOX.y) * (1.0 - uLow * 0.25);
  vec4 mv = viewMatrix * vec4(world, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, uSize * uScale / max(1.0, -mv.z)); // uSize in metres, uScale = pixels per metre at 1 m
  float edge = 1.0 - smoothstep(10.0, 16.0, length(rel.xz));
  float pulse = 1.0 - uPulse * (0.5 + 0.5 * sin(uTime * (1.2 + aSeed.w * 1.6) + aSeed.w * 60.0));
  vFade = edge * pulse;
}`;

const MOTE_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vFade;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = 1.0 - smoothstep(0.15, 0.5, length(c));
  gl_FragColor = vec4(uColor, uAlpha * vFade * d);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SHAFT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uTime;
varying vec2 vUv;
${NOISE}
void main() {
  float across = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
  float down = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
  float streak = 0.55 + 0.45 * noise2(vec2(vUv.x * 9.0 + uTime * 0.05, 0.5));
  gl_FragColor = vec4(uColor * (uAlpha * across * down * streak), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SHAFT_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** What the particles are at this hour and weather: fireflies, leaves or embers, with their look. */
export function moteKind(hour: number, weather: GradeWeather, smoke: boolean): 'fireflies' | 'leaves' | 'dust' | 'embers' | 'none' {
  if (smoke) return 'embers';
  if (weather === 'heat') return nightness(hour) > 0.5 ? 'fireflies' : 'dust';
  const n = nightness(hour);
  if (n > 0.5) return weather === 'rain' || weather === 'storm' || weather === 'fog' ? 'none' : 'fireflies';
  return weather === 'fog' ? 'none' : 'leaves';
}

const MOTES = {
  fireflies: {
    color: new THREE.Color(0.95, 1.25, 0.22),
    alpha: 0.9,
    size: 0.14,
    drift: [0.05, 0.08, 0.03],
    swirl: 0.9,
    pulse: 0.8,
    low: 0.2,
  },
  leaves: { color: new THREE.Color('#B39A62'), alpha: 0.8, size: 0.12, drift: [0.6, -0.35, 0.25], swirl: 0.6, pulse: 0, low: 0.0 },
  dust: { color: new THREE.Color('#E8DCC0'), alpha: 0.35, size: 0.05, drift: [0.12, 0.04, 0.08], swirl: 0.8, pulse: 0, low: 0.1 },
  embers: { color: new THREE.Color(2.4, 0.9, 0.25), alpha: 0.85, size: 0.08, drift: [0.15, 0.45, 0.1], swirl: 0.4, pulse: 0.35, low: 0.0 },
} as const;

/** Golden-hour strength 0..1 for the light shafts: around sunrise and sunset. */
export function shaftStrength(hour: number, weather: GradeWeather): number {
  if (weather === 'rain' || weather === 'storm') return 0;
  const h = ((hour % 24) + 24) % 24;
  const bell = (c: number, w: number): number => Math.max(0, 1 - Math.abs(h - c) / w);
  const golden = Math.max(bell(6.6, 1.4), bell(17.6, 1.3));
  return Math.min(1, golden * (weather === 'fog' ? 1.3 : 1));
}

interface MoteUniforms {
  [name: string]: THREE.IUniform;
  uFocus: THREE.IUniform<THREE.Vector3>;
  uTime: THREE.IUniform<number>;
  uScale: THREE.IUniform<number>;
  uSize: THREE.IUniform<number>;
  uDrift: THREE.IUniform<THREE.Vector3>;
  uSwirl: THREE.IUniform<number>;
  uPulse: THREE.IUniform<number>;
  uLow: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  uAlpha: THREE.IUniform<number>;
}

export function createAtmosphere(scene: THREE.Scene, look: LookSwitches): Atmosphere {
  const root = new THREE.Group();
  root.name = 'atmosphere';
  scene.add(root);
  const state = { mist: 0, motes: 'none', shafts: 0, pulse: 0 };
  const disposers: (() => void)[] = [];

  // Mist planes.
  const mist: { mesh: THREE.Mesh; color: THREE.Color; alpha: THREE.IUniform<number>; y: number; a: number }[] = [];
  const layers = MIST_LAYERS[look.mist] ?? [];
  if (layers.length) {
    const geo = new THREE.PlaneGeometry(MIST_SIZE, MIST_SIZE).rotateX(-Math.PI / 2);
    layers.forEach(([y, a], i) => {
      const color = new THREE.Color();
      const alpha = { value: 0 };
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: color }, uAlpha: alpha, uTime: LOOK.llTime, uSeed: { value: i * 3.7 } },
        vertexShader: MIST_VERTEX,
        fragmentShader: MIST_FRAGMENT,
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.visible = false;
      root.add(mesh);
      mist.push({ mesh, color, alpha, y, a });
      disposers.push(() => mat.dispose());
    });
    disposers.push(() => geo.dispose());
  }

  // Particles.
  let motes: { points: THREE.Points; u: MoteUniforms } | null = null;
  if (look.motes > 0) {
    const geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(look.motes * 4);
    let s = 0x9e3779b9;
    const rand = (): number => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(look.motes * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    const u: MoteUniforms = {
      uFocus: { value: new THREE.Vector3() },
      uTime: LOOK.llTime,
      uScale: { value: 600 },
      uSize: { value: 5 },
      uDrift: { value: new THREE.Vector3() },
      uSwirl: { value: 0 },
      uPulse: { value: 0 },
      uLow: { value: 0 },
      uColor: { value: new THREE.Color() },
      uAlpha: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    points.visible = false;
    root.add(points);
    motes = { points, u };
    disposers.push(() => (geo.dispose(), mat.dispose()));
  }

  // Light shafts (High).
  const shafts: { mesh: THREE.Mesh; alpha: THREE.IUniform<number>; off: THREE.Vector2 }[] = [];
  if (look.shafts) {
    const geo = new THREE.PlaneGeometry(2.4, 14).translate(0, -7, 0);
    const offsets = [
      [-7, -4],
      [-2, 5],
      [4, -6],
      [8, 3],
      [1, -1],
    ] as const;
    for (const [x, z] of offsets) {
      const alpha = { value: 0 };
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#FFE2B0') }, uAlpha: alpha, uTime: LOOK.llTime },
        vertexShader: SHAFT_VERTEX,
        fragmentShader: SHAFT_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.visible = false;
      root.add(mesh);
      shafts.push({ mesh, alpha, off: new THREE.Vector2(x, z) });
      disposers.push(() => mat.dispose());
    }
    disposers.push(() => geo.dispose());
  }

  const tmp = new THREE.Vector3();
  return {
    state,
    update(f) {
      // Mist: dawn and fog days (thicker); hidden when too faint to see.
      const fogDay = f.weather === 'fog' ? 0.5 : 0;
      const m0 = Math.min(1, dawnness(f.hour) * 0.85 + fogDay);
      const m = mist.length && m0 >= MIST_MIN ? m0 : 0;
      state.mist = m;
      for (const { mesh, color, alpha, y, a } of mist) {
        mesh.visible = m > 0;
        if (!mesh.visible) continue;
        mesh.position.set(f.focus.x, f.focus.y + y, f.focus.z);
        color.copy(f.fog).lerp(WHITE, 0.25);
        alpha.value = m * a;
      }

      // Particles.
      if (motes) {
        const kind = moteKind(f.hour, f.weather, f.smoke);
        state.motes = kind;
        motes.points.visible = kind !== 'none';
        if (kind !== 'none') {
          const k = MOTES[kind];
          const u = motes.u;
          u.uFocus.value.copy(f.focus);
          u.uScale.value = f.viewHeight / (2 * Math.tan((f.fov * Math.PI) / 360));
          u.uSize.value = k.size;
          u.uDrift.value.set(k.drift[0], k.drift[1], k.drift[2]);
          u.uSwirl.value = k.swirl;
          u.uPulse.value = state.pulse = f.flash < 1 ? 0 : k.pulse; // reduced flashing: steady
          u.uLow.value = k.low;
          u.uColor.value.copy(k.color);
          u.uAlpha.value = k.alpha;
        }
      }

      // Light shafts along the sun's direction, golden hours only.
      const a = shafts.length ? shaftStrength(f.hour, f.weather) : 0;
      state.shafts = a;
      for (const { mesh, alpha, off } of shafts) {
        mesh.visible = a > 0.02 && f.sunDir.y > 0.05;
        if (!mesh.visible) continue;
        // The sheet hangs from up the sun's direction and runs down the light's path to the ground.
        mesh.quaternion.setFromUnitVectors(UP, f.sunDir);
        tmp.copy(f.sunDir).multiplyScalar(13);
        mesh.position.set(f.focus.x + off.x + tmp.x, f.focus.y + tmp.y, f.focus.z + off.y + tmp.z);
        alpha.value = a * 0.09;
      }
    },
    dispose() {
      scene.remove(root);
      for (const d of disposers) d();
    },
  };
}

const WHITE = new THREE.Color(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
