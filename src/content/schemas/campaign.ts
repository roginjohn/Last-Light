import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/**
 * The campaign (B39, GAME_PLAN §3 and §15): relay masts to repair (the map's landmarks of kind
 * "mast"), the rescue called once enough are up, and the Final Night before it comes.
 */
export const CampaignBalanceSchema = v.strictObject({
  /** Repairing a mast: hold E within `reach` for `hold` seconds with these parts; heard `noise` metres off. */
  mast: v.strictObject({ reach: Positive, hold: Positive, noise: NonNegative, cost: v.array(v.strictObject({ item: Id, count: Count })) }),
  /** The rescue comes the dawn after the Final Night, `delay` nights after the last mast needed is up. */
  rescue: v.strictObject({ delay: Count }),
  /** The Final Night: every wave × `scale`, zombies' health × `health`, led by the `boss`. */
  final: v.strictObject({ scale: Positive, health: Positive, boss: Id }),
});
