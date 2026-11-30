import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Stack = v.strictObject({ item: Id, count: Count });

/**
 * A crafting recipe (B18, GAME_PLAN §10): inputs → one output stack, made by hand (held, anywhere)
 * or at a station (queued at home; stations work while Rook is away). `tech` gates it further.
 */
export const RecipeSchema = v.strictObject({
  id: Id,
  name: Name,
  /** "hand", or the id of a station structure (a structure of kind "station"). */
  station: Id,
  /** A tech node that must be known first (stations themselves are gated by their structure's `tech`). */
  tech: v.optional(Id),
  /** Needs its blueprint first (B20): an item whose `blueprint` is this recipe, found or dropped. */
  blueprint: v.optional(v.boolean()),
  /** Seconds of work (held by hand; at a station, sim time). */
  time: Positive,
  inputs: v.pipe(v.array(Stack), v.minLength(1)),
  output: Stack,
  /** The label on the right of the recipe list (mockup 08): Weapon, Medical, Material, Food, Tool, Vehicle (B34). */
  group: v.picklist(['weapon', 'tool', 'medical', 'material', 'food', 'vehicle']),
});

/** A tech tree node (B18): learned by paying its cost once its parents are known. Must stay acyclic. */
export const TechSchema = v.strictObject({
  id: Id,
  name: Name,
  requires: v.array(Id),
  /** Paid from the backpack, then the stash (empty for nodes known from the start). */
  cost: v.array(Stack),
  description: v.pipe(v.string(), v.maxLength(160)),
});

/** Crafting rules (balance/crafting.json). */
export const CraftingBalanceSchema = v.strictObject({
  /** Tech nodes known at the start of a game. */
  known: v.array(Id),
  /** Most jobs waiting at one kind of station. */
  queue: v.pipe(Count, v.maxValue(20)),
  /** Noise radius of a finished craft at a station (sawing, hammering), metres. */
  noise: v.pipe(v.number(), v.minValue(0)),
});

export type Recipe = v.InferOutput<typeof RecipeSchema>;
export type Tech = v.InferOutput<typeof TechSchema>;
