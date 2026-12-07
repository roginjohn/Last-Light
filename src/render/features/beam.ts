import * as THREE from 'three';

/**
 * The flashlight's visible cone (B66): brightest near the lens, fading along its length and toward
 * its soft edges, with dust drifting slowly through it. The dust is smooth noise that moves, never
 * twinkles; with reduced flashing it barely moves at all. One additive draw, only while the light is
 * on. Picture only: the stealth light field (what zombies see) is the simulation's, not this cone.
 *
 * The cone's geometry runs along local +z from the lens (z = 0) to the far end (z = 1).
 */
const VERTEX = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorld;
varying float vFacing;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vFacing = abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uTime;
uniform float uDust;
varying vec3 vLocal;
varying vec3 vWorld;
varying float vFacing;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  float t = clamp(vLocal.z, 0.0, 1.0);
  float along = smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.6);
  float soft = pow(vFacing, 1.4);
  vec3 drift = vec3(0.11, 0.05, 0.08) * uTime;
  float haze = noise(vWorld * 1.3 + drift);
  float motes = smoothstep(0.74, 0.86, noise(vWorld * 7.0 + drift * 2.5));
  float dust = mix(1.0, 0.55 + 0.7 * haze + 1.6 * motes, uDust);
  gl_FragColor = vec4(uColor * (uStrength * along * soft * dust), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface BeamCone {
  mesh: THREE.Mesh;
  /** Sets the strength (0 = off) and advances the dust. `flash` is the comfort scale (reduced flashing < 1). */
  update(strength: number, dt: number, flash: number): void;
  dispose(): void;
}

/** The visible cone with dust. `segments` keeps the outline round. */
export function createBeamCone(color = '#fff1d6', segments = 24): BeamCone {
  const uniforms = {
    uColor: { value: new THREE.Color(color) },
    uStrength: { value: 0 },
    uTime: { value: 0 },
    uDust: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const geometry = new THREE.ConeGeometry(1, 1, segments, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'beam-cone';
  mesh.renderOrder = 2;
  return {
    mesh,
    update(strength, dt, flash) {
      uniforms.uStrength.value = strength;
      // Reduced flashing: the dust drifts at a fifth of the speed and with less contrast.
      uniforms.uTime.value += dt * (flash < 1 ? 0.2 : 1);
      uniforms.uDust.value = flash < 1 ? 0.35 : 1;
      mesh.visible = strength > 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
