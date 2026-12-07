/** Quality tiers (BUILD_PLAN.md §5.1, §7.4). Gameplay is identical on every tier; only looks scale. */
export type QualityTier = 'low' | 'mobile' | 'medium' | 'high';

export interface QualityPreset {
  pixelRatioCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  /** 0..1 share of the full grass density. */
  grassDensity: number;
  /** Ambient occlusion post-processing (lazy-loaded). */
  ambientOcclusion: boolean;
  /** Crowd instances cast shadows (heroes and Rook always do when shadows are on). */
  crowdShadows: boolean;
  /** Render scale follows frame time between `minScale` and 1 (M1 phones; B58 desktops on Medium and High). */
  dynamicResolution: boolean;
  /**
   * The smallest render scale dynamic resolution may use (B58): phones go to 0.6 (a 3× screen at 2×
   * pixel ratio still looks sharp there); desktops stop at 0.75, where a big screen still reads clean.
   */
  minScale: number;
  /**
   * Floodlights (B23): how many get a real spot light (the nearest lit ones; the rest glow on the
   * ground), and how many of those cast shadows. A fixed pool, so lighting never recompiles at nightfall.
   */
  floodSpots: number;
  floodShadows: number;
  /** Light and atmosphere (B66): an on/off switch per feature. */
  look: LookSwitches;
}

/**
 * Light and atmosphere switches (B66). Low gets only the rim light and the grading (no extra draws);
 * light shafts and wet roads are High only. Picture only: none of these touch the simulation.
 */
export interface LookSwitches {
  /** Rim light on Rook, zombies, survivors and fences at night. */
  rim: boolean;
  /** Colour grading by time of day and weather (light tint and exposure). */
  grade: boolean;
  /** The flashlight's visible cone with dust in it. */
  beam: boolean;
  /** Lit windows at night. */
  windows: boolean;
  /** Dawn mist: how many large soft planes over the ground (2 or 4), 0 = off. */
  mist: number;
  /** Particles (fireflies at night, leaves by day, embers in heat): how many, 0 = off. */
  motes: number;
  /** Wind sway in grass and trees. */
  sway: boolean;
  /** Light shafts under lit lamps and through the trees at golden hours. */
  shafts: boolean;
  /** Wet roads in rain and storms (darker, glossy). */
  wetRoads: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = {
  low: {
    pixelRatioCap: 0.75,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    grassDensity: 0,
    ambientOcclusion: false,
    crowdShadows: false,
    dynamicResolution: false,
    minScale: 0.6,
    floodSpots: 2,
    floodShadows: 0,
    look: { rim: true, grade: true, beam: false, windows: false, mist: 0, motes: 0, sway: false, shafts: false, wetRoads: false },
  },
  // Phones (M1, MOBILE_PLAN §6): sharp on a 3× screen at 2× pixel ratio (no MSAA needed), one 1024
  // shadow map without crowd shadows, a third of the grass, no AO, and a render scale that follows
  // frame time so long sessions and hot phones stay smooth.
  mobile: {
    pixelRatioCap: 2,
    antialias: false,
    shadows: true,
    shadowMapSize: 1024,
    grassDensity: 0.3,
    ambientOcclusion: false,
    crowdShadows: false,
    dynamicResolution: true,
    minScale: 0.6,
    floodSpots: 2,
    floodShadows: 0,
    look: { rim: true, grade: true, beam: true, windows: true, mist: 0, motes: 48, sway: true, shafts: false, wetRoads: false },
  },
  medium: {
    pixelRatioCap: 1.25,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    grassDensity: 0.45,
    ambientOcclusion: false,
    crowdShadows: true,
    dynamicResolution: true,
    minScale: 0.75,
    floodSpots: 4,
    floodShadows: 0,
    look: { rim: true, grade: true, beam: true, windows: true, mist: 2, motes: 96, sway: true, shafts: false, wetRoads: false },
  },
  high: {
    pixelRatioCap: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    grassDensity: 1,
    ambientOcclusion: true,
    crowdShadows: true,
    dynamicResolution: true,
    minScale: 0.75,
    floodSpots: 6,
    floodShadows: 1,
    look: { rim: true, grade: true, beam: true, windows: true, mist: 4, motes: 220, sway: true, shafts: true, wetRoads: true },
  },
};

/**
 * Countable budgets CI enforces (BUILD_PLAN.md §7.4, placeholders until G0). Real fps is measured
 * on devices with the benchmark (`?bench=1`); `targetFps` is what it compares against.
 */
export const PERF_BUDGETS: Readonly<
  Record<QualityTier, { drawCalls: number; triangles: number; simMsPerTick: number; heapMB: number; targetFps: number }>
> = {
  low: { drawCalls: 80, triangles: 100_000, simMsPerTick: 4, heapMB: 200, targetFps: 30 },
  mobile: { drawCalls: 120, triangles: 250_000, simMsPerTick: 3, heapMB: 300, targetFps: 60 },
  medium: { drawCalls: 150, triangles: 250_000, simMsPerTick: 4, heapMB: 300, targetFps: 60 },
  high: { drawCalls: 250, triangles: 500_000, simMsPerTick: 4, heapMB: 400, targetFps: 60 },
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
  // Phones get the mobile tier (iPhones report "Apple GPU" and no deviceMemory; M1). Old, weak phones stay Low.
  if (h.mobile) return /apple/i.test(h.gpu) || (h.memoryGB >= 4 && h.cores >= 6) ? 'mobile' : 'low';
  if (INTEGRATED_GPU.test(h.gpu)) return 'medium';
  return 'high';
}

/**
 * The render size for a tier on this device: the pixel-ratio cap, and whether it follows the frame
 * pace (dynamic resolution).
 * - **A weak phone on Low** starts at the screen's CSS size (cap 1, not Low's 0.75, which is a blur
 *   on a small screen) and lets dynamic resolution find what it can hold.
 * - **A software renderer** (a VM, CI, a blocked GPU) never scales: nothing it could drop would
 *   bring frames on time, so the picture would only pump.
 * - **Desktops on Medium and High** (B58) scale down to 0.75 when frames run late (a laptop's
 *   integrated GPU on a big screen, a hot laptop on battery), and back up when they don't.
 */
export function resolutionPlan(
  tier: QualityTier,
  h: DeviceHints | undefined,
): { pixelRatioCap: number; dynamic: boolean; minScale: number } {
  const preset = QUALITY_PRESETS[tier];
  const software = !!h && SOFTWARE_GPU.test(h.gpu);
  if (h?.mobile && tier === 'low' && !software) return { pixelRatioCap: 1, dynamic: true, minScale: preset.minScale };
  return { pixelRatioCap: preset.pixelRatioCap, dynamic: preset.dynamicResolution && !software, minScale: preset.minScale };
}

export function resolveTier(requested: string | null | undefined, hints: DeviceHints): QualityTier {
  return requested === 'low' || requested === 'mobile' || requested === 'medium' || requested === 'high' ? requested : chooseTier(hints);
}
