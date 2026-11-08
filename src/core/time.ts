/**
 * Clamp a frame delta (seconds) to a safe range.
 * Negative deltas can appear after a hidden tab; huge ones after a stall.
 * Feeding either into the simulation would break the fixed-step accumulator.
 */
export const MAX_FRAME_DELTA = 0.1;

export function clampDelta(dt: number, max = MAX_FRAME_DELTA): number {
  if (!Number.isFinite(dt) || dt < 0) return 0;
  return dt > max ? max : dt;
}
