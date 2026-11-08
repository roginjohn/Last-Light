/** Quality tiers (BUILD_PLAN.md §5.1, §7.4). Gameplay is identical on every tier; only looks scale. */
export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatioCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = {
  low: { pixelRatioCap: 0.75, antialias: false, shadows: false, shadowMapSize: 512 },
  medium: { pixelRatioCap: 1.25, antialias: true, shadows: true, shadowMapSize: 1024 },
  high: { pixelRatioCap: 1.5, antialias: true, shadows: true, shadowMapSize: 2048 },
};

export interface DeviceHints {
  cores: number;
  memoryGB: number;
  mobile: boolean;
  gpu: string;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|software|basic render/i;
const INTEGRATED_GPU = /intel|uhd|iris|mali|adreno|powervr|apple gpu|videocore/i;

/** Picks a starting tier from device hints. Adaptive resolution (B58) refines it at runtime. */
export function chooseTier(h: DeviceHints): QualityTier {
  if (SOFTWARE_GPU.test(h.gpu)) return 'low';
  if (h.cores <= 2 || h.memoryGB <= 2) return 'low';
  if (h.mobile) return h.memoryGB >= 6 && h.cores >= 8 ? 'medium' : 'low';
  if (INTEGRATED_GPU.test(h.gpu)) return 'medium';
  return 'high';
}

export function resolveTier(requested: string | null | undefined, hints: DeviceHints): QualityTier {
  return requested === 'low' || requested === 'medium' || requested === 'high' ? requested : chooseTier(hints);
}
