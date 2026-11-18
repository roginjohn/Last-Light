import * as THREE from 'three';

/** Where Rook is (chest height): the see-through hole is around the line from the camera to here. */
const target: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0, -1000, 0) };
/** Radius of the hole around that line, metres. */
const RADIUS = 1.6;

/** Rook's position for the wall dither (B30): call each frame with his feet; the hole aims at his chest. */
export function setDitherTarget(x: number, y: number, z: number): void {
  target.value.set(x, y + 1, z);
}

/**
 * The see-through test (B30), GLSL. A fragment is dithered away when it's between the camera and
 * Rook (nearer the camera than he is), above his knees, and within `RADIUS` of the camera-to-Rook
 * line: fully gone near the line, thinning out (a 4×4 ordered dither) towards the edge. Shadows
 * don't use it (the depth pass isn't patched), so walls still shade the ground.
 */
export const DITHER_GLSL = /* glsl */ `
  {
    vec3 toT = uDitherTarget - cameraPosition;
    float lt = length(toT);
    vec3 dir = toT / max(lt, 1e-3);
    vec3 rel = vDitherWorld - cameraPosition;
    float along = dot(rel, dir);
    if (along < lt - 0.7 && vDitherWorld.y > uDitherTarget.y - 0.75) {
      float off = length(rel - dir * along);
      if (off < ${RADIUS.toFixed(2)}) {
        float keep = smoothstep(${(RADIUS * 0.45).toFixed(2)}, ${RADIUS.toFixed(2)}, off);
        ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
        float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
        if (keep < (bayer[p.x + p.y * 4] + 0.5) / 16.0) discard;
      }
    }
  }
`;

/** Rewrites a standard material's shaders to carry the world position and run the see-through test. */
export function patchDither(shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }): void {
  shader.uniforms.uDitherTarget = target;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDitherWorld;').replace(
    '#include <project_vertex>',
    `#include <project_vertex>
  vec4 ditherW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    ditherW = instanceMatrix * ditherW;
  #endif
  vDitherWorld = (modelMatrix * ditherW).xyz;`,
  );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vDitherWorld;\nuniform vec3 uDitherTarget;')
    .replace('void main() {', `void main() {${DITHER_GLSL}`);
}

/** Makes a material see-through around Rook (B30): walls, houses, trees and props between him and the camera. Idempotent. */
export function addDither(m: THREE.Material): void {
  if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.dither) return;
  m.userData.dither = true;
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    patchDither(shader);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|dither`;
  m.needsUpdate = true;
}

/** Adds the dither to every mesh's material under `root`. */
export function ditherAll(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) addDither(m as THREE.Material);
  });
}
