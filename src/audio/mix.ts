/**
 * Pure audio maths (B29, ADR 0034): volume curves, where a sound sits for the listener (Rook), and
 * which voices play when there are too many. No Web Audio here, so it's all unit-tested.
 */

/** Slider value 0..1 → gain. A perceptual curve (squared): half the slider is about −12 dB. */
export const sliderGain = (v: number): number => Math.max(0, Math.min(1, v)) ** 2;

export const dbToGain = (db: number): number => 10 ** (db / 20);

/**
 * A sound at (x, z) heard from the listener at (lx, lz), with the camera's right vector (rx, rz) on
 * the ground: its gain (1 at the listener, fading to 0 at `range`) and stereo pan (−1 left .. 1
 * right; centred close up, so a sound under Rook's feet isn't hard to one side).
 */
export function place(
  x: number,
  z: number,
  lx: number,
  lz: number,
  rx: number,
  rz: number,
  range: number,
): { gain: number; pan: number; dist: number } {
  const dx = x - lx,
    dz = z - lz;
  const dist = Math.hypot(dx, dz);
  if (dist >= range) return { gain: 0, pan: 0, dist };
  const fade = 1 - dist / range;
  const side = dist > 1e-6 ? (dx * rx + dz * rz) / dist : 0;
  return { gain: fade * fade, pan: Math.max(-1, Math.min(1, side * Math.min(1, dist / 4))), dist };
}

export interface Voice {
  id: string;
  /** When it started (seconds) and how loud it is for the listener (0..1). */
  at: number;
  gain: number;
}

/**
 * Whether a new voice of `id` (at loudness `gain`) may start, and which playing voice to stop for it:
 * at most `perId` of one sound and `total` in all. A full slot goes to the new voice only if it's
 * louder (nearer) than the quietest one playing; that one is stopped. Returns null (don't play) or
 * the index of the voice to stop (−1 for none).
 */
export function admit(voices: readonly Voice[], id: string, gain: number, perId: number, total: number): number | null {
  const same = voices.map((v, i) => [v, i] as const).filter(([v]) => v.id === id);
  const pool = same.length >= perId ? same : voices.length >= total ? voices.map((v, i) => [v, i] as const) : null;
  if (!pool) return -1;
  let quiet = -1,
    q = Infinity;
  for (const [v, i] of pool) if (v.gain < q || (v.gain === q && quiet >= 0 && v.at < (voices[quiet]?.at ?? 0))) [quiet, q] = [i, v.gain];
  return gain > q ? quiet : null;
}
