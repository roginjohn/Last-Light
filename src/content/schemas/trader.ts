import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Trust = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5));
const Stack = v.strictObject({ item: Id, count: Count });

/**
 * The wandering trader (B41, GAME_PLAN §16): Mack visits a claimed outpost (or home, before there's
 * one) every few days and stays a day. Each visit he brings a few offers: Rook's goods for his.
 * Trust (1–5) grows with every trade: higher trust opens better offers and asks a little less.
 * He never sells walls or relay parts (the content check); there's no currency, only barter.
 */
export const TraderBalanceSchema = v.strictObject({
  /** The first visit's day, and the days between visits (seeded, inclusive). */
  first: Count,
  every: v.tuple([Count, Count]),
  /** Talking to him: within this many metres of his cart. */
  reach: Positive,
  /** Offers he brings each visit, and how many times each can be taken. */
  stock: Count,
  times: Count,
  /** Trust: trades needed to reach levels 2–5; each level above 1 asks `discount` less of what Rook gives. */
  trust: v.strictObject({ trades: v.tuple([Count, Count, Count, Count]), discount: v.pipe(v.number(), v.minValue(0), v.maxValue(0.2)) }),
  offers: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        /** What Rook gives, and what he gets. */
        give: Stack,
        get: Stack,
        /** The trust needed to take it (shown, locked, below that). */
        trust: Trust,
        weight: Positive,
        /** Shown as rare (blueprints, the best parts). */
        rare: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
});
