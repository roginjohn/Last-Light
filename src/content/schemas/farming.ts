import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/**
 * Farming (B28, GAME_PLAN §11, mockup 27): garden beds at home grow one crop each, from seeds, over
 * in-game days while they have water. A bed's water drains over a day (faster for thirsty crops and in
 * heat); rain fills it, and so does a watering can filled at the lake or the river.
 */
export const FarmingBalanceSchema = v.strictObject({
  /** The structure that's a garden bed. */
  bed: Id,
  /** Plants one bed holds (one seed each). */
  spots: Count,
  /** How close Rook must be to a bed to plant, water or harvest (metres from its edge). */
  reach: Positive,
  /** The watering can: its empty and full items; it's filled within `fillReach` m of water at least `fillDepth` deep. */
  can: v.strictObject({ empty: Id, full: Id, fillDepth: Positive, fillReach: Positive }),
  /** A full bed's water lasts 1 / `drain` days for a medium crop; low and high crops drain at these shares of that. */
  water: v.strictObject({ drain: Positive, low: Positive, medium: Positive, high: Positive }),
  /** A zombie walking through a bed knocks its crop back one stage; not again within `cooldown` seconds. */
  trample: v.strictObject({ cooldown: Positive }),
  crops: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        name: v.pipe(v.string(), v.minLength(1), v.maxLength(30)),
        /** The seed item it's planted from (one per plant). */
        seed: Id,
        /** In-game days from planting to ready, while watered. */
        days: Positive,
        water: v.picklist(['low', 'medium', 'high']),
        /** What each plant gives at harvest, and how many seeds come back per plant. */
        item: Id,
        yield: Count,
        seedsBack: NonNegative,
      }),
    ),
    v.minLength(1),
  ),
});
