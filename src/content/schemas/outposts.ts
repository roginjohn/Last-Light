import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/**
 * Outposts and fast travel (B38, GAME_PLAN §8.4): small claimable camps away from home, each with a
 * bed, a stash and a few walls, and the day's fast travel between them.
 */
export const OutpostsBalanceSchema = v.strictObject({
  /** The ground an outpost holds, metres square, and the walls (or gates) it may have. */
  size: Positive,
  walls: Count,
  /** Interact reach of an outpost's camp (its bed, its stash). */
  reach: Positive,
  /** Claiming: hold E this long, paying this. */
  claim: v.strictObject({ hold: Positive, cost: v.array(v.strictObject({ item: Id, count: Count })) }),
  /** Holding E on the bed this long sleeps through to dawn (dusk or night only). */
  sleep: Positive,
  /** Slots in an outpost's stash. */
  stash: Count,
  /** Fast travel (day only): the trip's pace, metres per second of the clock (it moves on by the trip). */
  travel: v.strictObject({ speed: Positive }),
  spots: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        name: Name,
        x: v.number(),
        z: v.number(),
        /** The island outpost (GAME_PLAN O1): claimable once Rook owns a boat. */
        boat: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
});
