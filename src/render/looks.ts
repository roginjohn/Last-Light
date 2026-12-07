import type * as THREE from 'three';
import { addRim, RIM_STRUCTURE } from './rim';

/**
 * Material looks (B66): small shader patches the world's materials take by tag, driven by uniforms
 * shared across every patched material (setting one value each frame reaches them all).
 * - **glow**: emissive materials (lit windows, lamps) glow brighter at night.
 * - **sway**: grass and foliage move in the wind (vertex stage only).
 * - **wet**: roads darken and turn glossy in rain and storms (High only).
 * - **rim**: fences and other outlined pieces (rim.ts).
 * Every patch is neutral at its rest value (glow 1, wind 0, wet 0), so the day look is unchanged.
 * Tags travel in the material's cache key and name, so tiles built in the worker (packTile) get them
 * too when they're rebuilt on the main thread.
 */
export type LookTag = 'rim' | 'sway' | 'wet';

export const LOOK = {
  /** Emissive multiplier: 1 by day, up at night (lit windows, lamps). */
  llGlow: { value: 1 } as THREE.IUniform<number>,
  /** Wind sway amplitude in metres per metre of height (0 = still). */
  llWind: { value: 0 } as THREE.IUniform<number>,
  /** Seconds, for the sway. Frozen in look-dev so goldens hold still. */
  llTime: { value: 0 } as THREE.IUniform<number>,
  /** Road wetness 0..1. */
  llWet: { value: 0 } as THREE.IUniform<number>,
};

const isLookTag = (v: string | undefined): v is LookTag => v === 'rim' || v === 'sway' || v === 'wet';

/** Patches done per material (a WeakMap, not userData: a clone copies userData but not the patch). */
const DONE = /* @__PURE__ */ new WeakMap<THREE.Material, string[]>();

/** Patches a material once per kind; keeps patches it already has (rim, dither) and extends its cache key. */
function patch(m: THREE.MeshStandardMaterial, kind: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const done = DONE.get(m) ?? [];
  if (done.includes(kind)) return;
  DONE.set(m, [...done, kind]);
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    fn(shader);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}|${kind}`;
  m.needsUpdate = true;
}

const glow = (s: THREE.WebGLProgramParametersWithUniforms): void => {
  s.uniforms.llGlow = LOOK.llGlow;
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float llGlow;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= llGlow;');
};

const sway = (s: THREE.WebGLProgramParametersWithUniforms): void => {
  s.uniforms.llWind = LOOK.llWind;
  s.uniforms.llTime = LOOK.llTime;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float llWind;\nuniform float llTime;').replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
  {
    #ifdef USE_INSTANCING
      vec2 llAt = instanceMatrix[3].xz;
      float llH = max(position.y, 0.0);
    #else
      vec2 llAt = (modelMatrix * vec4(position, 1.0)).xz;
      float llH = 0.35; // merged foliage: the canopy shifts a little as one piece
    #endif
    float llPhase = llTime * 1.6 + dot(llAt, vec2(0.37, 0.23));
    vec2 llGust = vec2(sin(llPhase), 0.6 * cos(llPhase * 0.73 + 1.3));
    transformed.xz += llWind * llH * llGust;
  }`,
  );
};

const wet = (s: THREE.WebGLProgramParametersWithUniforms): void => {
  s.uniforms.llWet = LOOK.llWet;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float llWet;').replace(
    '#include <roughnessmap_fragment>',
    `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.22, llWet);
  diffuseColor.rgb *= 1.0 - 0.35 * llWet;`,
  );
};

/** Gives a material its looks: the tag's patch, and the night glow if it's emissive. */
export function applyLook(m: THREE.MeshStandardMaterial, tag: LookTag | undefined): void {
  if (m.emissive.r + m.emissive.g + m.emissive.b > 0) patch(m, 'glow', glow);
  if (tag === 'rim') addRim(m, RIM_STRUCTURE);
  else if (tag === 'sway') patch(m, 'sway', sway);
  else if (tag === 'wet') patch(m, 'wet', wet);
}

/** The look tag in a kit material's name (its cache key, kit.ts), if any. */
export function tagOfName(name: string): LookTag | undefined {
  const t = name.split('|')[7];
  return isLookTag(t) ? t : undefined;
}

/** Instanced grass (no kit material): sway by height. */
export function applySway(m: THREE.MeshStandardMaterial): void {
  patch(m, 'sway', sway);
}
