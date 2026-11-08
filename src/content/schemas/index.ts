import * as v from 'valibot';

/**
 * Content schemas (BUILD_PLAN.md §3, "content is data"). Every JSON file under `src/content/` is
 * checked against these in CI and when the game loads. Units: metres, seconds, kilograms.
 * Cross-references between collections are checked in `../validate.ts`.
 */

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Chance = v.pipe(v.number(), v.minValue(0), v.maxValue(1));

const ITEM_CATEGORIES = ['material', 'food', 'water', 'medical', 'tool', 'weapon', 'ammo', 'part'] as const;

export const ItemSchema = v.strictObject({
  id: Id,
  name: Name,
  category: v.picklist(ITEM_CATEGORIES),
  /** Most of this item one inventory slot holds. */
  stack: v.pipe(Count, v.maxValue(999)),
  /** Kilograms per unit. */
  weight: NonNegative,
  description: v.pipe(v.string(), v.maxLength(160)),
});

/** Combat stats for an item. `id` is the item's id, and that item must have category "weapon". */
export const WeaponSchema = v.strictObject({
  id: Id,
  class: v.picklist(['melee', 'ranged']),
  damage: Positive,
  /** Reach (melee) or effective range (ranged), metres. */
  range: Positive,
  /** Seconds between attacks. */
  cooldown: Positive,
  staminaCost: NonNegative,
  /** Hits before it breaks. */
  durability: Count,
  /** Push distance on hit, metres. */
  knockback: NonNegative,
  critChance: Chance,
});

const ZOMBIE_VISUALS = ['walker', 'runner', 'brute'] as const;

export const ZombieSchema = v.strictObject({
  id: Id,
  name: Name,
  /** Which character build the renderer uses. */
  visual: v.picklist(ZOMBIE_VISUALS),
  health: Positive,
  /** Collision radius, metres. */
  radius: v.pipe(v.number(), v.gtValue(0), v.maxValue(1.5)),
  /** Chase speed, m/s. Wandering uses `balance/zombies.json` → wanderSpeedScale. */
  speed: Positive,
  damage: NonNegative,
  attackInterval: Positive,
  sightRange: Positive,
  hearingRange: Positive,
  xp: v.pipe(v.number(), v.integer(), v.minValue(0)),
  /** Loot table id rolled on death. */
  loot: Id,
});

export const LootTableSchema = v.strictObject({
  id: Id,
  /** How many times the table is rolled. */
  rolls: v.pipe(v.number(), v.integer(), v.minValue(0)),
  entries: v.pipe(
    v.array(
      v.pipe(
        v.strictObject({ item: Id, weight: Positive, min: Count, max: Count }),
        v.check((e) => e.min <= e.max, 'min must be ≤ max'),
      ),
    ),
    v.minLength(1),
  ),
});

/**
 * A group of zombies placed in the world (test scenes now; map spawn rules from B31): fixed
 * `members`, and/or `scatter` blocks that place `count` zombies at random in a rectangle.
 */
export const SpawnGroupSchema = v.pipe(
  v.strictObject({
    id: Id,
    /** How far (metres) members wander from where they spawned. */
    leash: Positive,
    members: v.optional(v.array(v.strictObject({ zombie: Id, x: v.number(), z: v.number() })), []),
    scatter: v.optional(
      v.array(
        v.strictObject({
          zombie: Id,
          count: v.pipe(Count, v.maxValue(2000)),
          /** Centre and size of the rectangle, metres. */
          x: v.number(),
          z: v.number(),
          width: Positive,
          depth: Positive,
        }),
      ),
      [],
    ),
  }),
  v.check((g) => g.members.length + g.scatter.length > 0, 'a spawn group needs members or scatter'),
);

/** One schema per file in `balance/` (file name = section name). */
export const BALANCE_SCHEMAS = {
  /** Rook's movement feel (B06). Speeds in m/s, rates per second, times in seconds. */
  player: v.pipe(
    v.strictObject({
      walkSpeed: Positive,
      sprintSpeed: Positive,
      crouchSpeed: Positive,
      /** How fast speed builds up toward the target, and how fast it drops (m/s²). */
      acceleration: Positive,
      deceleration: Positive,
      /** Collision radius, metres. */
      radius: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
      staminaMax: Positive,
      sprintDrain: Positive,
      staminaRegen: Positive,
      /** Pause after spending stamina before it regenerates. */
      regenDelay: NonNegative,
      /** After running dry, sprinting needs this much stamina back. */
      sprintMinStamina: NonNegative,
      dodgeSpeed: Positive,
      dodgeDuration: Positive,
      /** Invulnerable for this long from the start of a dodge. */
      dodgeIframes: NonNegative,
      dodgeCost: NonNegative,
      dodgeCooldown: NonNegative,
      /** A dodge pressed this long before it's allowed still happens (input buffering, ~120 ms). */
      inputBuffer: NonNegative,
    }),
    v.check((p) => p.walkSpeed < p.sprintSpeed && p.crouchSpeed < p.walkSpeed, 'speeds must be crouch < walk < sprint'),
    v.check((p) => p.dodgeIframes <= p.dodgeDuration, 'dodgeIframes must be ≤ dodgeDuration'),
    v.check((p) => p.dodgeCost <= p.staminaMax && p.sprintMinStamina <= p.staminaMax, 'costs must fit in staminaMax'),
  ),
  zombies: v.strictObject({
    /** Wander speed as a fraction of each zombie's chase speed. */
    wanderSpeedScale: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** Largest random heading change per tick while wandering, radians. */
    wanderTurn: NonNegative,
  }),
};

export type Item = v.InferOutput<typeof ItemSchema>;
export type Weapon = v.InferOutput<typeof WeaponSchema>;
export type Zombie = v.InferOutput<typeof ZombieSchema>;
export type LootTable = v.InferOutput<typeof LootTableSchema>;
export type SpawnGroup = v.InferOutput<typeof SpawnGroupSchema>;
export type Balance = { [K in keyof typeof BALANCE_SCHEMAS]: v.InferOutput<(typeof BALANCE_SCHEMAS)[K]> };
