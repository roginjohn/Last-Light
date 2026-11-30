import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Share = v.pipe(v.number(), v.gtValue(0), v.maxValue(1));
const Range = v.pipe(
  v.tuple([Positive, Positive]),
  v.check(([a, b]) => a <= b, 'a range runs low to high'),
);
const Waters = v.pipe(v.array(v.picklist(['lake', 'river', 'sea', 'marsh', 'flood'])), v.minLength(1));

/**
 * Fishing (B27, GAME_PLAN §12, mockup 28): cast from the shore (or a pier), wait for a bite, hook
 * it, then reel with one tension bar: hold to reel, release to ease off; slack lets it go, too
 * tight snaps the line. Each species pulls in its own way and has its own sweet spot.
 */
export const FishingBalanceSchema = v.strictObject({
  /** The tool kind a rod counts as (an item with `tool` this, carried anywhere). */
  rod: Id,
  /** How far Rook can cast (metres), and how deep the water there must be. */
  reach: Positive,
  minDepth: Positive,
  /** Seconds the cast takes before the bobber sits. */
  cast: Positive,
  /** Seconds before a bite (before bonuses), and how long a bite lasts to hook it. */
  wait: Range,
  window: Positive,
  /** Bait items, best first: one is used per fish hooked. */
  bait: v.array(Id),
  /** Bite-rate multipliers. `deepFrom`: water this deep at the bobber counts as a deep spot. */
  bonus: v.strictObject({ bait: Positive, dawnDusk: Positive, deep: Positive, deepFrom: Positive, pier: Positive }),
  /** The tension bar, 0..1 a second: reeling and easing rates, seconds of slack before it's off, the starting tension, the sweet spot's centre; a dart pulls `dartPull` a second for `dartFor` s. */
  tension: v.strictObject({
    reel: Positive,
    ease: Positive,
    slack: Positive,
    start: Share,
    centre: Share,
    dartFor: Positive,
    dartPull: Positive,
  }),
  /** Quick-fish: the share of the catch kept, and how much longer a fish takes. */
  quick: v.strictObject({ share: Share, slower: v.pipe(v.number(), v.minValue(1)) }),
  /** A zombie this close stops the fishing. */
  cancelNear: Positive,
  /** One raw fish per this many kilograms (at least one). */
  kgPerFish: Positive,
  /** Chance a bite is junk instead of a fish. */
  junk: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  species: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        name: v.string(),
        water: Waters,
        weight: Positive,
        /** What it gives: raw fish by weight, or one of this item. */
        item: Id,
        kg: Range,
        /** Width of the sweet spot (0..1 of the bar); seconds in it to land it; steady pull a second; darts a second. */
        sweet: Share,
        time: Positive,
        pull: NonNegative,
        dart: NonNegative,
        /** Only at dawn or dusk, only with bait, never with quick-fish. */
        rare: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
  junkTable: v.array(
    v.strictObject({ id: Id, name: v.string(), water: Waters, weight: Positive, loot: Id, rare: v.optional(v.boolean(), false) }),
  ),
});
