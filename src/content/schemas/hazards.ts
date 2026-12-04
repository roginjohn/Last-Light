import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Range = v.pipe(
  v.tuple([Positive, Positive]),
  v.check(([a, b]) => a <= b, 'a range runs low to high'),
);

/**
 * Hazards (B44, GAME_PLAN §5, §7 and §16): lightning in storms, fire, cold and heat, toxic zones,
 * and the home's rain tank. Weather's own effects (sight, noise, water, wetness) are in the radio's
 * weather kinds.
 */
export const HazardsBalanceSchema = v.strictObject({
  /** In a storm a strike comes every `every` seconds (seeded); with `chance` it hits a piece at the base. A `rod` within `radius` takes it instead. */
  lightning: v.strictObject({ every: Range, chance: Share, rod: Id, radius: Positive }),
  /**
   * Fire: `burns` are the pieces that catch. One burns `burn` seconds at `dps`; each second it may catch
   * one within `reach` (`spread`), never more than `max` at once, never in wet weather. Rook within
   * `near` m is hurt `hurt` a second. Water puts one out (`water` items; `empty` is what a used one becomes).
   * A running `spark.structure` (the generator) may start one on a hot day (`perMinute`).
   * `blazes` are street fires that never go out (B52, Harbor City): Rook within `r` is hurt `hurt` a second.
   */
  fire: v.strictObject({
    burns: v.array(Id),
    burn: Positive,
    dps: Positive,
    spread: Share,
    reach: Positive,
    max: Count,
    near: Positive,
    hurt: Positive,
    water: v.array(Id),
    empty: v.record(Id, Id),
    spark: v.strictObject({ structure: Id, perMinute: Share }),
    blazes: v.optional(v.array(v.strictObject({ id: Id, x: v.number(), z: v.number(), r: Positive })), []),
  }),
  /**
   * Warmth, −1 (freezing) … 1 (heatstroke), 0 comfortable: nights away from home cool it (`night` a
   * second, ×`wet` in wet weather, `swim` in the water), hot days warm it (`heat`); home brings it back
   * (`recover`). The `jacket` worn cuts the cold by `jacketCut`. Past `warn` it shows; at ±1 it hurts `dps`.
   */
  warmth: v.strictObject({
    night: Positive,
    wet: Positive,
    swim: Positive,
    heat: Positive,
    recover: Positive,
    jacket: Id,
    jacketCut: Share,
    warn: Share,
    dps: Positive,
  }),
  /** Toxic zones: toxin builds `rate` a second inside without a working `mask` (one `filter` per `filterSeconds`), eases `recover` outside; full, it hurts `dps`. */
  toxic: v.strictObject({
    mask: Id,
    filter: Id,
    filterSeconds: Positive,
    rate: Positive,
    recover: Positive,
    dps: Positive,
    zones: v.array(v.strictObject({ id: Id, name: v.string(), x: v.number(), z: v.number(), r: Positive })),
  }),
  /** The home's rain tank: in wet weather a `item` into the stash every `every` seconds, up to `max` of them there. */
  tank: v.strictObject({ item: Id, every: Positive, max: Count }),
});
