import * as THREE from 'three';
import { addRim } from '../rim';

/**
 * Crowd shader (BUILD_PLAN.md §5.3, rigid-part skinning): the standard lit material, with the
 * vertex stage moving each vertex by its joint's baked transform for this instance's frame. Frames
 * are blended linearly. Per-instance attributes: `aAnim` (first row, frame count, phase in frames,
 * frames per second) and `aTint` (colour for tint-masked parts).
 */
const HEADER = /* glsl */ `
attribute float aJoint;
attribute float aTintMask;
attribute vec4 aAnim;
attribute vec3 aTint;
uniform sampler2D uAnimTex;
uniform float uTime;
mat4 crowdM;
mat4 crowdJoint(int row, int joint) {
  int c = joint * 3;
  vec4 r0 = texelFetch(uAnimTex, ivec2(c, row), 0);
  vec4 r1 = texelFetch(uAnimTex, ivec2(c + 1, row), 0);
  vec4 r2 = texelFetch(uAnimTex, ivec2(c + 2, row), 0);
  return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0)));
}
mat4 crowdMatrix() {
  float f = mod(uTime * aAnim.w + aAnim.z, aAnim.y);
  float f0 = floor(f);
  float f1 = mod(f0 + 1.0, aAnim.y);
  int j = int(aJoint + 0.5);
  float a = f - f0;
  return crowdJoint(int(aAnim.x + f0), j) * (1.0 - a) + crowdJoint(int(aAnim.x + f1), j) * a;
}
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: Record<string, THREE.IUniform>, withNormals: boolean): void {
  Object.assign(shader.uniforms, uniforms);
  let v = shader.vertexShader.replace('#include <common>', `#include <common>\n${HEADER}`);
  if (withNormals) {
    v = v
      .replace('#include <beginnormal_vertex>', 'crowdM = crowdMatrix();\nvec3 objectNormal = mat3(crowdM) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = (crowdM * vec4(position, 1.0)).xyz;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), aTint, aTintMask);');
  } else {
    v = v.replace('#include <begin_vertex>', 'crowdM = crowdMatrix();\nvec3 transformed = (crowdM * vec4(position, 1.0)).xyz;');
  }
  shader.vertexShader = v;
}

export function animTexture(data: Float32Array, width: number, height: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export interface CrowdMaterials {
  material: THREE.MeshStandardMaterial;
  /** Shadow-map material with the same vertex animation. */
  depth: THREE.MeshDepthMaterial;
  /** Animation time in seconds; set every frame. */
  time: THREE.IUniform<number>;
  dispose(): void;
}

export function createCrowdMaterials(texture: THREE.DataTexture): CrowdMaterials {
  const time: THREE.IUniform<number> = { value: 0 };
  const uniforms = { uAnimTex: { value: texture }, uTime: time };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  material.onBeforeCompile = (s) => patch(s, uniforms, true);
  material.customProgramCacheKey = () => 'crowd';
  addRim(material); // B66: zombies outline at night
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => patch(s, uniforms, false);
  depth.customProgramCacheKey = () => 'crowd-depth';
  return {
    material,
    depth,
    time,
    dispose() {
      material.dispose();
      depth.dispose();
      texture.dispose();
    },
  };
}
