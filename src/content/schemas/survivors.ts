import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(24));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/** The seven survivor roles (GAME_PLAN §8.5). */
export const ROLES = ['mechanic', 'medic', 'cook', 'guard', 'scavenger', 'farmer', 'fisher'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Survivors (B40, GAME_PLAN §8.5): people answering a distress call come to live at the base, one
 * to a bunk, and each does a job whose effect lands at dawn. They eat from the stash and sleep in a
 * bunk; neglected (hungry or without a bunk) or injured, their job does `neglect` of its effect.
 * They never leave and never die off-screen, and never go on runs.
 */
export const SurvivorsBalanceSchema = v.strictObject({
  /** Most survivors at a base; each needs one of these built (`bed`, a structure). */
  cap: Count,
  bed: Id,
  /** Answering a call: hold E within `reach` of the survivor for `hold` seconds. */
  recruit: v.strictObject({ reach: Positive, hold: Positive }),
  /** Food points each eats at dawn, from food in the stash. */
  upkeep: Positive,
  /** A neglected or injured survivor's share of their job's effect. */
  neglect: Share,
  /** Walking pace about the base, m/s. */
  speed: Positive,
  /** A breach within `reach` of a survivor at night injures them with this chance, for `days` dawns. */
  injury: v.strictObject({ reach: Positive, chance: Share, days: Count }),
  roles: v.strictObject({
    /** Repairs walls overnight: this share of the night's damage to walls still standing is undone at dawn. */
    mechanic: v.strictObject({ share: Share }),
    /** Heals Rook this much at dawn, mends the injured and cures an infection. */
    medic: v.strictObject({ heal: Positive }),
    /** Meals stretch: hunger (Rook's and the survivors' upkeep) × `food`; stamina regen × `stamina`. */
    cook: v.strictObject({ food: Share, stamina: Positive }),
    /** Shoots at zombies within `range` of the post every `every` seconds at night. */
    guard: v.strictObject({ range: Positive, damage: Positive, every: Positive }),
    /** A bundle from this loot table into the stash at dawn. */
    scavenger: v.strictObject({ loot: Id }),
    /** Every planted bed is watered up to this at dawn. */
    farmer: v.strictObject({ water: Share }),
    /** A small catch into the stash at dawn. */
    fisher: v.strictObject({ item: Id, count: Count }),
  }),
  /** First names given to newcomers (not reused while someone has it). */
  names: v.pipe(v.array(Name), v.minLength(4)),
});
