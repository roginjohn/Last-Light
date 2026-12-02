import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Share = v.pipe(v.number(), v.gtValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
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
  /** Lures (B43), best first: never used up; carried, a cast uses one, and predators (`lure`) only bite on one. */
  lures: v.array(Id),
  /** Rods (B43), best first: the best carried widens the sweet spot by `sweet` and casts `reach` m further. */
  rods: v.pipe(v.array(v.strictObject({ item: Id, sweet: NonNegative, reach: NonNegative })), v.minLength(1)),
  /** From a boat (B43): deep-water species bite where the bobber's water is at least `deep` metres. */
  boat: v.strictObject({ deep: Positive }),
  /** Fish traps (B43): at most `max` set, each holding up to `hold` catches, filling by `daily` each dawn; collected within `reach`; set in water `minDepth` deep. */
  trap: v.strictObject({ max: Count, hold: Count, daily: Range, reach: Positive, minDepth: Positive }),
  /** The cast net (B43), from a boat or a pier: `time` seconds to haul, `catch` small fish, into water `minDepth` deep. */
  net: v.strictObject({ time: Positive, catch: Range, minDepth: Positive }),
  /** The spear (B43): hold E `hold` s standing in water at least `minDepth` deep; it strikes with `chance`. */
  spear: v.strictObject({ hold: Positive, chance: Share, minDepth: Positive }),
  /** Bite-rate multipliers. `deepFrom`: water this deep at the bobber counts as a deep spot. */
  bonus: v.strictObject({ bait: Positive, lure: Positive, dawnDusk: Positive, deep: Positive, deepFrom: Positive, pier: Positive }),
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
        /** Availability (B43): only by day or only at night; only on a lure; only cast from a boat into deep water. */
        when: v.optional(v.picklist(['day', 'night'])),
        lure: v.optional(v.boolean(), false),
        boat: v.optional(v.boolean(), false),
        /** Other gear that takes it (B43): traps, the cast net, the spear. */
        trap: v.optional(v.boolean(), false),
        net: v.optional(v.boolean(), false),
        spear: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
  junkTable: v.array(
    v.strictObject({
      id: Id,
      name: v.string(),
      water: Waters,
      weight: Positive,
      loot: Id,
      rare: v.optional(v.boolean(), false),
      /** A message in a bottle (B43): it also reveals the next lore note not yet read. */
      lore: v.optional(v.boolean(), false),
    }),
  ),
  /** Lore notes found in bottles (B43), read in order. */
  lore: v.array(v.strictObject({ id: Id, title: v.pipe(v.string(), v.maxLength(60)), text: v.pipe(v.string(), v.maxLength(240)) })),
});
