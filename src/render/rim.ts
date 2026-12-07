import * as THREE from 'three';

/**
 * Rim light (B66): a view-facing edge glow in the moon's colour on Rook, zombies, survivors and
 * fences, so at night they separate from the dark ground without lifting the whole picture. One set
 * of uniforms is shared by every patched material, so setting the strength each frame is free; at
 * strength 0 (daytime) the pixels are exactly as before. Cheap enough for Low (a few ALU per pixel).
 */
export const RIM = {
  /** 0..1; grade.ts drives it with the time of day (night 1, day 0) times the tier's switch. */
  llRim: { value: 0 } as THREE.IUniform<number>,
  /** Linear colour of the rim (the moon's colour). */
  llRimColor: { value: /* @__PURE__ */ new THREE.Color('#9DB6E8') } as THREE.IUniform<THREE.Color>,
};

/**
 * The rim's shape. Round things (characters, zombies) take a tight edge; flat-shaded pieces (fence
 * planks, posts) face the camera at wide angles, so they take a softer edge and a small moonlit lift
 * that keeps them apart from the ground.
 */
export interface RimShape {
  /** Edge falloff exponent: higher is a thinner outline. */
  power: number;
  /** Strength at a full edge (emissive radiance, linear). */
  gain: number;
  /** Flat lift over the whole surface, as a share of the rim colour. */
  lift: number;
}

const RIM_CHARACTER: RimShape = { power: 3, gain: 0.42, lift: 0 };
export const RIM_STRUCTURE: RimShape = { power: 1.8, gain: 0.2, lift: 0.03 };

const f = (v: number): string => v.toFixed(3);
const fragment = (r: RimShape): string => /* glsl */ `#include <emissivemap_fragment>
  {
    float llEdge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
    totalEmissiveRadiance += llRimColor * (llRim * (${f(r.gain)} * pow(llEdge, ${f(r.power)}) + ${f(r.lift)}));
  }`;

function patchRim(shader: THREE.WebGLProgramParametersWithUniforms, shape: RimShape): void {
  shader.uniforms.llRim = RIM.llRim;
  shader.uniforms.llRimColor = RIM.llRimColor;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float llRim;\nuniform vec3 llRimColor;')
    .replace('#include <emissivemap_fragment>', fragment(shape));
}

/** Materials already patched (a WeakSet, not userData: a clone copies userData but not the patch). */
const RIMMED = /* @__PURE__ */ new WeakSet<THREE.Material>();

/** Gives a material the rim light. Idempotent; keeps any patch the material already has (crowd, rig, dither). */
export function addRim(m: THREE.Material, shape: RimShape = RIM_CHARACTER): void {
  if (!(m instanceof THREE.MeshStandardMaterial) || RIMMED.has(m)) return;
  RIMMED.add(m);
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    patchRim(shader, shape);
  };
  const key = m.customProgramCacheKey.bind(m);
  const tag = `|rim${shape.power},${shape.gain},${shape.lift}`;
  m.customProgramCacheKey = () => `${key()}${tag}`;
  m.needsUpdate = true;
}
