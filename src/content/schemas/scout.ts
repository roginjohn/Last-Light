import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Range = v.pipe(
  v.tuple([NonNegative, NonNegative]),
  v.check(([a, b]) => a <= b, 'a range runs low to high'),
);

/**
 * Scout the dog (B24, GAME_PLAN §8.6): where and when he's found, how he moves, his commands, his
 * nose, bond and hunger, and how he gets hurt (he never dies). Ranges scale with his bond level
 * (low at level 1, high at the top level).
 */
export const ScoutBalanceSchema = v.strictObject({
  /** He waits here from this day on, and joins Rook when Rook comes within `joinReach`. */
  foundDay: v.pipe(v.number(), v.integer(), v.minValue(1)),
  foundAt: v.strictObject({ x: v.number(), z: v.number() }),
  joinReach: Positive,
  radius: Positive,
  /** Metres per second. */
  walk: Positive,
  run: Positive,
  follow: v.strictObject({
    /** He keeps about this far from Rook… */
    distance: Positive,
    /** …and runs to catch up past this. */
    leash: Positive,
  }),
  health: v.strictObject({
    max: Positive,
    /** At this much health or less he limps home and rests until dawn, when he's whole again. He never drops below 1. */
    limpAt: Positive,
    /** Damage a second from each zombie close enough to snap at him. */
    contactDps: NonNegative,
    /** Health a second when fed and not limping. */
    regen: NonNegative,
  }),
  /** Marks lootable sites within this range (by bond level), metres. */
  nose: Range,
  guard: v.strictObject({
    /** Barks when zombies come this close to his post at the weakest wall. */
    range: Positive,
    /** The bark's noise radius, and seconds between warnings in the feed. */
    noise: NonNegative,
    warnEvery: Positive,
  }),
  lure: v.strictObject({
    /** Zombies this close to Rook can be lured; how many (by bond level). */
    range: Positive,
    count: Range,
    /** He runs this far past them, barking (noise radius `noise` every `barkEvery` s), for at most `time` s. */
    distance: Positive,
    noise: Positive,
    barkEvery: Positive,
    time: Positive,
    cooldown: NonNegative,
  }),
  fetch: v.strictObject({
    /** He fetches from the nearest site within `range` that isn't spent: one roll of `loot`. */
    range: Positive,
    loot: Id,
    cooldown: NonNegative,
  }),
  bond: v.strictObject({
    /** Bond points where each level starts (level 1 at the first). */
    levels: v.pipe(v.array(NonNegative), v.minLength(2)),
    names: v.pipe(v.array(v.string()), v.minLength(2)),
    perCommand: NonNegative,
    perFeed: NonNegative,
    perMinute: NonNegative,
  }),
  hunger: v.strictObject({
    /** Hunger runs 100 (fed) → 0, this much a second. */
    perSecond: NonNegative,
    /** He eats from the stash's food when at home and below this. */
    eatBelow: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
    /** Below this he's hungry: no healing, no bond from time together. */
    hungryBelow: v.pipe(v.number(), v.minValue(0), v.maxValue(100)),
  }),
});
