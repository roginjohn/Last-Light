import * as v from 'valibot';

const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.gtValue(0), v.maxValue(1));

/**
 * Wading and swimming (B26, GAME_PLAN §4.3): the depth bands and what they do. Depths in metres;
 * the bands start at `wade` (slow, noisy) and `swim` (no weapons, stamina drains, a full pack
 * slows you). Zombies and Scout never go into swim-depth water.
 */
export const WaterBalanceSchema = v.pipe(
  v.strictObject({
    wade: Positive,
    swim: Positive,
    /** Rook's speed while wading, ×. */
    wadeSpeed: Share,
    /** Zombies' and Scout's speed while wading, ×. */
    zombieWade: Share,
    /** Rook's speed swimming, ×, before the pack's weight. */
    swimSpeed: Share,
    /** A full backpack takes this share off swimming speed. */
    packSlow: v.pipe(v.number(), v.minValue(0), v.maxValue(0.9)),
    /** Stamina per second while swimming (no regeneration). */
    swimDrain: Positive,
    /** Health per second once stamina is gone while swimming (never at once). */
    drown: Positive,
    /** Footstep noise ×, wading and swimming. */
    wadeNoise: Positive,
    swimNoise: Positive,
    /** How far below the surface Rook's feet are while swimming (the renderer draws him there). */
    sink: Positive,
  }),
  v.check((w) => w.wade < w.swim, 'wading starts shallower than swimming'),
);
