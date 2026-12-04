import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Index = v.pipe(v.number(), v.integer(), v.minValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Items = v.array(v.strictObject({ item: Id, count: Count }));

/**
 * A room of a site's plan (B48), in the plan's order. A `safe` room is a refuge: nothing waits
 * in it, its door can be barred from inside, and its cot sleeps Rook through the night. A `teach`
 * room shows one threat (`lesson`, a zombie id) on its own, with a `hint` when Rook first walks
 * in; a `test` room asks the same of him with company, and must come after its teach room.
 */
const SiteRoomSchema = v.strictObject({
  name: v.string(),
  kind: v.optional(v.picklist(['safe', 'teach', 'test'])),
  lesson: v.optional(Id),
  hint: v.optional(v.string()),
});

/**
 * A door of the plan, in its order. Locked by a key (`item`: held E with it opens the door, and
 * the key is used up) or shut until a switch opens it (`switch`: true); `bar`: a safe room's door
 * Rook can bar and unbar from inside. No lock: an open doorway.
 */
const SiteDoorSchema = v.strictObject({
  name: v.optional(v.string()),
  lock: v.optional(v.union([v.strictObject({ item: Id }), v.strictObject({ switch: v.literal(true) })])),
  bar: v.optional(v.boolean()),
});

/**
 * Something Rook holds E at, in plan metres from the building's north-west corner:
 * - `search`: gives `gives` once (a key, supplies; a `note` reads out in the feed);
 * - `switch`: with `needs` in the pack (used up), opens door `opens`;
 * - `goal`: finishes the site (gives `gives`; `effect` "water": the plant runs);
 * - `bed`: the safe room's cot (sleeps through the night, as an outpost's bed).
 */
const SitePointSchema = v.strictObject({
  id: Id,
  name: v.string(),
  kind: v.picklist(['search', 'switch', 'goal', 'bed']),
  x: v.number(),
  z: v.number(),
  gives: v.optional(Items, []),
  needs: v.optional(Id),
  opens: v.optional(Index),
  note: v.optional(v.string()),
  effect: v.optional(v.picklist(['water'])),
  /** The look the render gives it (a desk, a locker…). */
  model: v.picklist(['desk', 'cabinet', 'locker', 'breaker', 'console', 'cot']),
});

/** A zombie waiting in the site, in plan metres. */
const ResidentSchema = v.strictObject({ zombie: Id, x: v.number(), z: v.number() });

const SiteSchema = v.strictObject({
  /** The `site` option on the map prop that draws it. */
  id: Id,
  name: v.string(),
  rooms: v.pipe(v.array(SiteRoomSchema), v.minLength(2)),
  doors: v.pipe(v.array(SiteDoorSchema), v.minLength(1)),
  points: v.array(SitePointSchema),
  residents: v.array(ResidentSchema),
});
export type SiteDef = v.InferOutput<typeof SiteSchema>;

/**
 * Signature sites (B48, GAME_PLAN §4.2): set pieces with a lock-and-key route, teach-then-test
 * rooms and a safe room. Each site's floor plan (rooms and doors) is on its map prop; this names
 * the rooms, locks the doors and fills them.
 */
export const SitesBalanceSchema = v.strictObject({
  sites: v.pipe(v.array(SiteSchema), v.minLength(1)),
  /** Its residents come out when Rook is within `wake` metres of a site, and go back past `sleep`. */
  wake: Positive,
  sleep: Positive,
  /** Metres from a point or a door's middle that E reaches. */
  reach: Positive,
  /** Seconds of held E: searching, a switch, the goal, a key in a lock, barring a door, lying down on the cot. */
  hold: v.strictObject({ search: Positive, switch: Positive, goal: Positive, unlock: Positive, bar: Positive, bed: Positive }),
  /** A goal's noise (metres): restarting machinery is loud. */
  goalNoise: NonNegative,
  /** Worn gear that armors Rook (B48: the riot vest): its item and the armor it adds. */
  armor: v.array(v.strictObject({ item: Id, value: v.pipe(v.number(), v.gtValue(0), v.maxValue(0.5)) })),
  /** The running plant's water, put in the home stash each dawn. */
  water: Items,
});
