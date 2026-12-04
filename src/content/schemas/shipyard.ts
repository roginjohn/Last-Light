import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/**
 * The shipyard (B49, GAME_PLAN §13–14): a claimed place at Gull Bay where a big hull is restored on
 * the slipway, a stage a day, and launched.
 */
export const ShipyardBalanceSchema = v.strictObject({
  /** The outpost whose claim opens the yard. */
  outpost: Id,
  /** The vehicle restored here, and the launch spot it goes into the water at. */
  vehicle: Id,
  launch: Id,
  /** The hulk on the slipway (world metres; yaw: its bow's way, 0 = +x). */
  hulk: v.strictObject({ x: v.number(), z: v.number(), rot: v.number() }),
  /** Interact reach of the hulk (it's big), and how long E is held to start a stage. */
  reach: Positive,
  hold: Positive,
  /** The tech every stage needs. */
  tech: Id,
  /**
   * The stages, in order: each is paid for (the backpack, then the yard's stash) and started at the
   * hulk, and is done at the next dawn. The parts each puts in its slots; the last one launches it.
   */
  stages: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        name: Name,
        cost: v.pipe(v.array(v.strictObject({ item: Id, count: Count })), v.minLength(1)),
        parts: v.record(Id, Id),
      }),
    ),
    v.minLength(1),
  ),
});
