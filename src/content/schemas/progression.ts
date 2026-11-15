import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));

/** The skill trees (GAME_PLAN §10): Scavenger, Fighter, Engineer (Rook's specialty) and Survivor. */
const TREES = ['scavenger', 'fighter', 'engineer', 'survivor'] as const;

/**
 * The numbers perks can change (B20). Each is read where it's used: `add` values are summed onto
 * the base, then `mul` values multiply it (so two ×0.85 perks make ×0.7225).
 */
const STATS = [
  /** Seconds to loot or gather (×). */
  'loot.time',
  /** Noise radius of looting and gathering (×). */
  'loot.noise',
  /** Backpack slots (+). */
  'backpack.slots',
  /** Sprint speed (×). */
  'sprint.speed',
  /** Stamina per swing (×). */
  'swing.stamina',
  /** Melee damage (×). */
  'swing.damage',
  /** Stamina per dodge (×). */
  'dodge.stamina',
  /** Rook's armor, 0..0.9 (+): damage taken × (1 − armor). */
  'armor',
  /** Wall repair speed (×). */
  'repair.rate',
  /** Share of the cost given back on demolishing (+). */
  'build.refund',
  /** Crafting time, by hand and at stations (×). */
  'craft.time',
  /** Health of walls, gates and stations built or upgraded from now on (×). */
  'structure.hp',
  /** Food drain (×). */
  'food.drain',
  /** Water drain (×). */
  'water.drain',
  /** Health from bandages, medicine and food (×). */
  'heal.amount',
  /** Stamina regeneration (×). */
  'stamina.regen',
] as const;
export type Stat = (typeof STATS)[number];

/** One change a perk makes. */
const ModifierSchema = v.strictObject({ stat: v.picklist(STATS), op: v.picklist(['add', 'mul']), value: v.number() });

/** A perk (B20, GAME_PLAN §10): one skill point, in a tree, at a tier (tier n needs n − 1 perks of that tree first). */
export const PerkSchema = v.strictObject({
  id: Id,
  name: Name,
  tree: v.picklist(TREES),
  tier: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(4)),
  /** The short line under the name (mockup 11), e.g. "−15% stamina per swing". */
  effect: v.pipe(v.string(), v.minLength(1), v.maxLength(48)),
  modifiers: v.pipe(v.array(ModifierSchema), v.minLength(1)),
});

/** XP, levels and the dawn (balance/progression.json). */
export const ProgressionBalanceSchema = v.strictObject({
  /** XP for level n → n+1 is `first` × `growth`^(n−1), rounded. */
  levels: v.strictObject({
    first: Positive,
    growth: v.pipe(v.number(), v.minValue(1), v.maxValue(3)),
    max: v.pipe(v.number(), v.integer(), v.minValue(2)),
  }),
  /** Skill points per level gained. */
  points: v.pipe(v.number(), v.integer(), v.minValue(1)),
  /** Dawn XP: for surviving (plus `perNight` × the night's number), and `defensePer100` per 100 defense rating, all × the dawn bonus. */
  dawn: v.strictObject({ survive: NonNegative, perNight: NonNegative, defensePer100: NonNegative }),
  /** A trap's kill grants this share of the zombie's XP (Rook's own blows grant it all; drops fall either way). */
  trapKillShare: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** XP for each item crafted and each blueprint learned. */
  craft: NonNegative,
  blueprint: NonNegative,
  /** The skill trees' names and lines (mockup 11). */
  trees: v.pipe(
    v.array(v.strictObject({ id: v.picklist(TREES), name: Name, description: v.pipe(v.string(), v.maxLength(80)) })),
    v.length(TREES.length),
  ),
});

export type Perk = v.InferOutput<typeof PerkSchema>;
