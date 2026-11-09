import * as v from 'valibot';

/** The save format's version (B21). Bump it with a migration in `migrations.ts` whenever a slice changes shape. */
export const SAVE_VERSION = 1;

/**
 * A save file (B21, ADR 0024): the envelope (version, when, the world's seed and night, the sim's
 * tick and random state) and `game`, one slice per sim module (see `sim/persist`).
 */
export const SaveFileSchema = v.object({
  version: v.pipe(v.number(), v.integer(), v.minValue(1)),
  /** ISO time it was written. */
  savedAt: v.string(),
  /** The night setup and seed the world was made with (a save only loads into the same ones). */
  night: v.string(),
  seed: v.union([v.string(), v.number()]),
  /** Day number, for the menus ("Day 3"). */
  day: v.pipe(v.number(), v.integer(), v.minValue(1)),
  tick: v.pipe(v.number(), v.integer(), v.minValue(0)),
  rng: v.pipe(v.array(v.number()), v.length(4)),
  game: v.record(v.string(), v.unknown()),
});

export type SaveFile = v.InferOutput<typeof SaveFileSchema>;
