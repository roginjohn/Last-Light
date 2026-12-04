import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Whole = v.pipe(v.number(), v.integer(), v.minValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));

/**
 * What a base level asks before it can be reached (B51, GAME_PLAN §8.3): tech known, pieces standing
 * at home, walls of a tier or better, survivors living at the base.
 */
const NeedsSchema = v.strictObject({
  tech: v.optional(v.array(Id), []),
  pieces: v.optional(v.array(v.strictObject({ structure: Id, count: Count })), []),
  walls: v.optional(v.strictObject({ tier: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(4)), count: Count })),
  survivors: v.optional(Whole, 0),
});

const LevelSchema = v.strictObject({
  level: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)),
  name: Name,
  /** The walled core it's meant for, metres (shown; the walls themselves are the player's). */
  core: v.tuple([Positive, Positive]),
  /** Most wall and gate segments standing near home. */
  walls: Count,
  /** Building is allowed within this distance of home, metres. */
  radius: Positive,
  /** Most of a piece standing at home at this level (the second watchtower comes at level 5). */
  limits: v.optional(v.record(Id, Whole), {}),
  /** Beds the safehouse itself gives survivors (level 5's second floor), and radio channels (the roof mast). */
  beds: v.optional(Whole, 0),
  channels: v.optional(Whole, 0),
  /** Paid at the safehouse to reach it (the backpack, then the stash); level 1's is empty. */
  cost: v.array(v.strictObject({ item: Id, count: Count })),
  needs: v.optional(NeedsSchema, {}),
  /** What it brings, one short line each (the safehouse's card). */
  adds: v.pipe(v.array(v.pipe(v.string(), v.maxLength(60))), v.minLength(1)),
});

/** Base levels (balance/levels.json, B51): visible home progress. */
export const LevelsBalanceSchema = v.strictObject({
  /** The safehouse at home: its footprint (centre, size, yaw) and its door (where E is held). */
  safehouse: v.strictObject({
    x: v.number(),
    z: v.number(),
    w: Positive,
    d: Positive,
    rot: v.number(),
    door: v.strictObject({ x: v.number(), z: v.number() }),
  }),
  /** Interact reach of the door, and how long E is held to raise the level. */
  reach: Positive,
  hold: Positive,
  /** Raising a level is loud (zombies hear building). */
  noise: NonNegative,
  levels: v.pipe(v.array(LevelSchema), v.minLength(1)),
  /** Pieces that count as beds for survivors, and how many each holds (the bunk 1, the bunkhouse 2). */
  beds: v.record(Id, Count),
  /** Watchtowers: at night a zombie within `range` of one is called out (by direction), at most every `every` seconds; the guard's reach × `guard`. */
  watch: v.strictObject({ structure: Id, range: Positive, every: Positive, guard: Positive }),
  /** The med station: Rook heals `heal` HP a second within `reach`; injured survivors mend `mend` more dawns a dawn. */
  med: v.strictObject({ structure: Id, reach: Positive, heal: Positive, mend: Whole }),
  /** Decor: each piece standing at home adds `per` to the survivors' work, up to `max` pieces; `happy` of them cheer them up. */
  decor: v.strictObject({ per: Share, max: Count, happy: Count }),
});
