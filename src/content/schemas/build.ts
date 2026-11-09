import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Hex = v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/));

/**
 * A buildable structure (B17, GAME_PLAN §8.1): a 2 m wall or gate segment of one tier. `next` is
 * the tier it upgrades to (wood → scrap → concrete → reinforced). Traps, lights, stations and the
 * rest of the build menu join this collection in their batches.
 */
export const StructureSchema = v.strictObject({
  id: Id,
  name: Name,
  /** Walls block everyone; gates let Rook through (zombies must break them). */
  kind: v.picklist(['wall', 'gate']),
  /** 1 = wood … 4 = reinforced. */
  tier: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(4)),
  hp: Positive,
  /** Paid from the backpack, then the stash. Demolishing refunds `build.refund` of it. */
  cost: v.pipe(v.array(v.strictObject({ item: Id, count: Count })), v.minLength(1)),
  /** The structure this upgrades to (same kind, next tier), paying that one's cost. */
  next: v.optional(Id),
  /** Tint of the barricade model for this tier. */
  tint: Hex,
  description: v.pipe(v.string(), v.maxLength(160)),
});

/** Building rules (balance/build.json). */
export const BuildBalanceSchema = v.strictObject({
  /** Segment length, metres (walls snap end to end on a 1 m grid). */
  segment: Positive,
  /** Building is allowed within this distance of home (centre of the piece), metres. */
  radius: Positive,
  /** Share of a structure's cost given back on demolishing. */
  refund: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Noise radius when a piece goes up or is upgraded (zombies hear building). */
  noise: NonNegative,
  /** Defense rating: points per 100 HP of standing walls and gates. */
  ratingPerHp: Positive,
});

export type Structure = v.InferOutput<typeof StructureSchema>;
