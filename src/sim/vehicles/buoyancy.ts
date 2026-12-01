/**
 * Boats on the water (B36, ADR 0041): pure rules, so the feel can be tested without a world.
 *
 * A boat's hull rides a damped spring toward where the water holds it: its heave (height over the
 * surface) settles to −draft/2 and its roll to the swell's lean, both critically damped by `settle`
 * so a knock (Rook climbing in, a wave, a hard turn) dies away without ringing or blowing up.
 */
export interface Float {
  /** Height of the hull's waterline over the surface, metres (negative sits lower). */
  heave: number;
  vy: number;
  /** Roll about its length, radians. */
  roll: number;
  vr: number;
}

export const restingFloat = (draft: number): Float => ({ heave: -draft / 2, vy: 0, roll: 0, vr: 0 });

/**
 * One tick of the hull toward rest (`heave` → −draft/2, `roll` → `lean`): the exact step of a
 * critically damped spring (ω = settle), so it's stable at any tick length; clamped either way.
 */
export function floatStep(f: Float, draft: number, lean: number, settle: number, dt: number): void {
  [f.heave, f.vy] = spring(f.heave, f.vy, -draft / 2, settle, dt);
  [f.roll, f.vr] = spring(f.roll, f.vr, lean, settle, dt);
  f.heave = Math.max(-draft * 2, Math.min(draft, f.heave));
  f.roll = Math.max(-0.6, Math.min(0.6, f.roll));
}

function spring(x: number, v: number, rest: number, w: number, dt: number): [number, number] {
  const x0 = x - rest,
    b = v + w * x0,
    e = Math.exp(-w * dt);
  return [rest + (x0 + b * dt) * e, (v - w * b * dt) * e];
}

/**
 * The swell's lean on a hull (radians): a slow sway `amp` wide, more as it turns hard (the rower
 * leaning into it), and the storm's waves (`waves` 0..1+) make it bigger.
 */
export function swell(t: number, amp: number, waves: number, turn: number): number {
  return amp * (0.4 + waves) * Math.sin(t * 1.3) + Math.max(-0.25, Math.min(0.25, turn * 0.15));
}

/** Afloat where the water is at least its draft deep; shallower, it's aground and won't go on. */
export const afloat = (depth: number, draft: number): boolean => depth >= draft;

/**
 * Where an unmoored boat drifts (m/s, world x and z): with the current down a river, else with the
 * wind on still water.
 */
export function driftOf(flow: { x: number; z: number } | null, wind: number, speed: number): { x: number; z: number } {
  if (flow) {
    const n = Math.hypot(flow.x, flow.z) || 1;
    return { x: (flow.x / n) * speed, z: (flow.z / n) * speed };
  }
  return { x: Math.sin(wind) * speed, z: Math.cos(wind) * speed };
}

/** The mooring within `reach` of (x, z), nearest first, or null. */
export function mooringAt<M extends { x: number; z: number }>(moorings: readonly M[], x: number, z: number, reach: number): M | null {
  let best: M | null = null,
    d = reach;
  for (const m of moorings) {
    const e = Math.hypot(x - m.x, z - m.z);
    if (e <= d) [best, d] = [m, e];
  }
  return best;
}

/**
 * Rowing on stamina (B36): a stroke drains `row` stamina a second while the oars pull; out of
 * stamina, the boat still moves at `tired` of its top speed.
 */
export function rowing(stamina: number, pulling: boolean, row: number, dt: number, tired = 0.35): { cost: number; top: number } {
  if (!pulling || row <= 0) return { cost: 0, top: 1 };
  return stamina > 0 ? { cost: Math.min(stamina, row * dt), top: 1 } : { cost: 0, top: tired };
}
