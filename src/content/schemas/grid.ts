import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Cost = v.array(v.strictObject({ item: Id, count: v.pipe(v.number(), v.integer(), v.minValue(1)) }));

/** A repair: what it takes, how long E is held, how far it carries. */
const RepairSchema = v.strictObject({ cost: Cost, hold: Positive, noise: Positive });

/**
 * Rekindle the Grid (B46, GAME_PLAN §15.1, mockup 29): Pinewood's substations and the lines
 * between them, the zones they light, and what a lit zone gives. The grid is a graph: substations
 * and zones are nodes, lines are edges. A zone is powered while a path of repaired lines runs to
 * it from a repaired source substation (zones pass power on).
 */
export const GridBalanceSchema = v.strictObject({
  /** Within this many metres of a substation's yard or a line's fault, Rook can work on it. */
  reach: Positive,
  substations: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        name: v.string(),
        /** Where Rook stands to repair it (in front of the transformers). */
        x: v.number(),
        z: v.number(),
        /** Fed from outside the map (the transmission line): power starts here. */
        source: v.optional(v.boolean(), false),
      }),
    ),
    v.minLength(1),
  ),
  /** Places that light up: a rectangle [x0, z0, x1, z1] of world metres; lamp posts inside are its streetlights. */
  zones: v.array(
    v.strictObject({
      id: Id,
      name: v.string(),
      area: v.tuple([v.number(), v.number(), v.number(), v.number()]),
      /** Home's zone: lit, it feeds the base's power networks. */
      home: v.optional(v.boolean(), false),
      /** Yard and camp lights where the zone has no streetlights: poles the grid stands up (the lamp head's spot). */
      lights: v.optional(v.array(v.strictObject({ x: v.number(), z: v.number() })), []),
    }),
  ),
  /** Lines between nodes (substation or zone ids), each down at one fault Rook must repair. */
  lines: v.array(
    v.strictObject({
      id: Id,
      from: Id,
      to: Id,
      fault: v.strictObject({ x: v.number(), z: v.number() }),
    }),
  ),
  repair: v.strictObject({ substation: RepairSchema, line: RepairSchema }),
  /** Streetlights in a lit zone, at dusk and night: zombies under one are seen and slowed. */
  lamps: v.strictObject({ radius: Positive, slow: Share, phases: v.array(v.picklist(['dawn', 'day', 'dusk', 'night'])) }),
  /** What a lit zone gives, at points Rook holds E: fuel at a pump, food from a freezer, batteries from a charger. */
  services: v.array(
    v.strictObject({
      id: Id,
      kind: v.picklist(['pump', 'freezer', 'charger']),
      zone: Id,
      x: v.number(),
      z: v.number(),
      item: Id,
      /** Given each completed hold, and the most it holds (refilled each dawn while lit). */
      per: v.pipe(v.number(), v.integer(), v.minValue(1)),
      stock: v.pipe(v.number(), v.integer(), v.minValue(1)),
      hold: Positive,
    }),
  ),
  /** Rook's flashlight charges in a lit zone (share of a full battery a second). */
  charge: v.pipe(v.number(), v.minValue(0)),
  /** A lit zone's claimed outpost has an electric fence: a zombie striking its walls takes this and is staggered. */
  fence: v.strictObject({ damage: Positive, stagger: Positive }),
  /** Home's zone lit: each base power network gets these watts. */
  feed: Positive,
  /** Lit zones hum and glow: day roamers there × this (GAME_PLAN §15.1's trade-off). */
  draw: v.pipe(v.number(), v.minValue(1)),
  /** Outages (radio events): after a stormy day a line may go down; from night `from`, Brutes may wreck a substation. */
  outages: v.strictObject({
    storm: v.strictObject({ weather: v.array(Id), chance: Share }),
    brute: v.strictObject({ from: v.pipe(v.number(), v.integer(), v.minValue(1)), chance: Share }),
  }),
});
export type GridBalance = v.InferOutput<typeof GridBalanceSchema>;
