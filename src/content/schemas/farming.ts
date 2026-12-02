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
  /**
   * Plots (B42): every structure that grows crops, the plants it holds, and how it lives with the
   * weather: `open` fields get crows by day; `cover` (a greenhouse) keeps out rain, heat and storms.
   */
  plots: v.pipe(
    v.array(v.strictObject({ structure: Id, spots: Count, open: v.optional(v.boolean(), false), cover: v.optional(v.boolean(), false) })),
    v.minLength(1),
  ),
  /** Soil (B42): ★1 to ★`max`, a star per `compost` used; each star above 1 gives `bonus` more yield. */
  soil: v.strictObject({ compost: Id, max: Count, bonus: NonNegative }),
  /**
   * Crows (B42): once a day an open plot's crop loses `take` plants with this `chance`, unless a
   * scarecrow (that structure) or Scout is within `scare` metres.
   */
  crows: v.strictObject({ chance: v.pipe(v.number(), v.minValue(0), v.maxValue(1)), take: Count, scare: Positive, scarecrow: Id }),
  /** Sprinklers (B42): while powered, they keep every plot within `radius` watered. */
  sprinkler: v.strictObject({ structure: Id, radius: Positive }),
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
        /** Tall crops (corn, sunflowers, wheat) are flattened by storms in the open (B42). */
        tall: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
});
