/** Quality tiers (BUILD_PLAN.md §5.1, §7.4). Gameplay is identical on every tier; only looks scale. */
export type QualityTier = 'low' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatioCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  /** 0..1 share of the full grass density. */
  grassDensity: number;
  /** Ambient occlusion post-processing (lazy-loaded). */
  ambientOcclusion: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = {
  low: { pixelRatioCap: 0.75, antialias: false, shadows: false, shadowMapSize: 512, grassDensity: 0, ambientOcclusion: false },
  medium: { pixelRatioCap: 1.25, antialias: true, shadows: true, shadowMapSize: 1024, grassDensity: 0.45, ambientOcclusion: false },
  high: { pixelRatioCap: 1.5, antialias: true, shadows: true, shadowMapSize: 2048, grassDensity: 1, ambientOcclusion: true },
};

/** Countable per-frame budgets CI enforces (BUILD_PLAN.md §7.4). Real fps is measured on devices. */
export const PERF_BUDGETS: Readonly<Record<QualityTier, { drawCalls: number; triangles: number }>> = {
  low: { drawCalls: 80, triangles: 100_000 },
  medium: { drawCalls: 150, triangles: 250_000 },
  high: { drawCalls: 250, triangles: 500_000 },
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
