import { EQUIP_SLOTS } from '../slots';
import * as v from 'valibot';
import { BuildBalanceSchema, PowerBalanceSchema } from './build';
import { CraftingBalanceSchema } from './crafting';
import { DirectorBalanceSchema } from './director';
import { ProgressionBalanceSchema } from './progression';
import { ScavengeBalanceSchema, TOOLS } from './scavenge';
import { StealthBalanceSchema } from './stealth';
import { SurvivalBalanceSchema, UseEffectSchema } from './survival';
import { WorldBalanceSchema } from './world';
import { RadioBalanceSchema } from './radio';
import { WaterBalanceSchema } from './water';
import { FishingBalanceSchema } from './fishing';
import { FarmingBalanceSchema } from './farming';
import { ScoutBalanceSchema } from './scout';
import { CampaignBalanceSchema } from './campaign';
import { OutpostsBalanceSchema } from './outposts';
import { SurvivorsBalanceSchema } from './survivors';
import { TraderBalanceSchema } from './trader';
import { HazardsBalanceSchema } from './hazards';
import { RosterBalanceSchema } from './roster';
import { GridBalanceSchema } from './grid';
import { TidesBalanceSchema } from './tides';
import { ShipyardBalanceSchema } from './shipyard';
import { SitesBalanceSchema } from './sites';
import { PartSchema, VehiclesBalanceSchema } from './vehicles';
import { LevelsBalanceSchema } from './levels';
import { JournalBalanceSchema } from './journal';
import { ArsenalBalanceSchema, ModSchema, ShotSchema, ThrowSchema } from './arsenal';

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

/** Equipment slots (GAME_PLAN §9). Weapons go to primary (melee) or ranged by their weapon class. */
export { EQUIP_SLOTS };

/**
 * How an item sits in Rook's hand (B63): the hand pose and carry follow the kind of item, not its id.
 * Weapons default by class (`defaultGrip`); a holdable tool sets one. `light` is the off hand (the flashlight).
 */
export const GRIPS = ['blunt', 'blade', 'heavy', 'pistol', 'long', 'bow', 'throw', 'rod', 'carry', 'light'] as const;

const ITEM_CATEGORIES = ['material', 'food', 'water', 'medical', 'tool', 'weapon', 'ammo', 'part', 'clothing', 'blueprint'] as const;

export const ItemSchema = v.strictObject({
  id: Id,
  name: Name,
  category: v.picklist(ITEM_CATEGORIES),
  /** Most of this item one inventory slot holds. */
  stack: v.pipe(Count, v.maxValue(999)),
  /** Kilograms per unit. */
  weight: NonNegative,
  description: v.pipe(v.string(), v.maxLength(160)),
  /** Equipment slot this item is worn in (clothing, tools). Weapons don't set it: their class decides. */
  equip: v.optional(v.picklist(['head', 'body', 'hands', 'feet', 'tool', 'back'])),
  /** What this item counts as for gathering (B14): carried anywhere, it opens what needs that tool. */
  tool: v.optional(v.picklist(TOOLS)),
  /** Seconds one battery lasts (the flashlight, B15). The item's wear holds the charge left. */
  charge: v.optional(Positive),
  /** What using it does (B16): eat, drink, heal, cure. Items without it can't be used yet. */
  use: v.optional(UseEffectSchema),
  /** Blueprints (B20): the recipe it teaches, learned the moment Rook picks it up. */
  blueprint: v.optional(Id),
  /** A vehicle part (B34): its slot kind, the vehicles it fits, quality and durability, and what it adds. */
  part: v.optional(PartSchema),
  /** A throwable (B50): bottle, firecracker, molotov, pipe bomb. */
  throw: v.optional(ThrowSchema),
  /** A weapon mod (B50): grip tape, nails, a scope, a silencer. */
  mod: v.optional(ModSchema),
  /** How it's held (B63). Weapons default by class; a tool Rook can hold sets one. */
  grip: v.optional(v.picklist(GRIPS)),
});

/** Combat stats for an item. `id` is the item's id, and that item must have category "weapon". */
export const WeaponSchema = v.pipe(
  v.strictObject({
    id: Id,
    class: v.picklist(['melee', 'ranged']),
    damageType: v.picklist(['blunt', 'edged']),
    damage: Positive,
    /** Width of the swing arc, degrees. */
    arc: v.pipe(v.number(), v.gtValue(0), v.maxValue(360)),
    /** Seconds from the start of the swing to the impact frame. Must be shorter than the cooldown. */
    windup: Positive,
    /** Seconds a hit target is staggered (can't act). */
    stagger: NonNegative,
    /** Feedback tier: screen shake, hit-stop and particles (balance/combat.json). */
    feedback: v.picklist(['small', 'medium', 'large']),
    /** Noise radius of a swing that connects, metres (used by the AI from B09). */
    noise: NonNegative,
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
    /** Ranged weapons (B50): what a shot is. */
    shot: v.optional(ShotSchema),
  }),
  v.check((w) => w.windup < w.cooldown, 'windup must be shorter than cooldown'),
  v.check((w) => (w.class === 'ranged') === !!w.shot, 'ranged weapons (and only they) have a shot'),
);

const ZOMBIE_VISUALS = ['walker', 'runner', 'brute', 'drowned', 'crawler', 'screamer', 'bloater', 'armored'] as const;

export const ZombieSchema = v.strictObject({
  id: Id,
  name: Name,
  /** Which character build the renderer uses. */
  visual: v.picklist(ZOMBIE_VISUALS),
  /** Behavior tree archetype (B09): walkers crowd in, runners rush and flank, brutes push through. */
  /** drowned (B33): lurks in shallow water, quick in it and slow out of it, and can go into deep water. */
  /** crawler, screamer, bloater (B45): hides and grabs legs; shrieks to call the crowd; bursts into a toxic cloud. */
  behavior: v.picklist(['walker', 'runner', 'brute', 'drowned', 'crawler', 'screamer', 'bloater']),
  health: Positive,
  /** Collision radius, metres. */
  radius: v.pipe(v.number(), v.gtValue(0), v.maxValue(1.5)),
  /** Damage reduction 0..1 before damage-type modifiers. */
  armor: v.pipe(v.number(), v.minValue(0), v.maxValue(0.9)),
  /** How much knockback it shrugs off, 0..1 (Brutes barely move). */
  knockbackResist: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Chase speed, m/s. Wandering uses `balance/zombies.json` → wanderSpeedScale. */
  speed: Positive,
  damage: NonNegative,
  attackInterval: Positive,
  sightRange: Positive,
  /** Width of the sight cone, degrees. Inside `ai.awareRadius` they notice you from any side. */
  sightAngle: v.pipe(v.number(), v.gtValue(0), v.maxValue(360)),
  hearingRange: Positive,
  /** Reach of its attack (beyond both bodies' radii), metres. */
  attackRange: Positive,
  /** Seconds between starting an attack and the hit: the window to dodge. */
  attackWindup: Positive,
  /** Damage per blow against walls (B10): Brutes smash gates. */
  structureDamage: NonNegative,
  xp: v.pipe(v.number(), v.integer(), v.minValue(0)),
  /** Loot table id rolled on death. */
  loot: Id,
});

export const LootTableSchema = v.strictObject({
  id: Id,
  /** Chance the table gives anything at all (zombie drops, B20); 1 when left out. */
  chance: v.optional(Chance),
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

const Point = v.strictObject({ x: v.number(), z: v.number() });

/** A defended home (B10): where Rook wakes up, its wall segments, and where night waves come from. */
export const BaseSchema = v.strictObject({
  id: Id,
  /** Bed / respawn point. */
  home: Point,
  walls: v.pipe(
    v.array(
      v.strictObject({
        /** Centre on the 1 m grid (whole metres): a 2 m segment's ends sit on grid points (sockets). */
        x: v.pipe(v.number(), v.integer()),
        z: v.pipe(v.number(), v.integer()),
        /** 0 runs along x, 1 along z (quarter turns). */
        rot: v.picklist([0, 1]),
        /** Which structure (B17): a wall or gate of some tier. Gates let Rook through. */
        structure: Id,
      }),
    ),
    v.minLength(1),
  ),
  spawnPoints: v.pipe(v.array(v.strictObject({ id: Id, x: v.number(), z: v.number(), radius: Positive })), v.minLength(1)),
});

/**
 * A night setup (B10): the base defended and night 1's hand-made waves from its spawn points,
 * started by the clock at nightfall (B12). From night 2 the director builds the waves (B19).
 */
export const NightSchema = v.strictObject({
  id: Id,
  base: Id,
  waves: v.pipe(
    v.array(
      v.strictObject({
        /** A wave ends when every zombie in it is dead, or after this many seconds. */
        timeout: Positive,
        spawns: v.pipe(v.array(v.strictObject({ zombie: Id, count: Count, point: Id })), v.minLength(1)),
      }),
    ),
    v.minLength(1),
  ),
});

/** One schema per file in `balance/` (file name = section name). */
export const BALANCE_SCHEMAS = {
  /** Building (B17). */
  build: BuildBalanceSchema,
  /** Crafting (B18). */
  crafting: CraftingBalanceSchema,
  /** The night director (B19). */
  director: DirectorBalanceSchema,
  /** XP, levels and the dawn (B20). */
  progression: ProgressionBalanceSchema,
  /** Scavenging (B14). */
  scavenge: ScavengeBalanceSchema,
  /** Noise, light and stealth (B15). */
  stealth: StealthBalanceSchema,
  /** Survival meters (B16). */
  survival: SurvivalBalanceSchema,
  /** Power, lights and traps (B23). */
  power: PowerBalanceSchema,
  /** Scout the dog (B24). */
  scout: ScoutBalanceSchema,
  radio: RadioBalanceSchema,
  water: WaterBalanceSchema,
  fishing: FishingBalanceSchema,
  farming: FarmingBalanceSchema,
  /** The Garage, part slots and vehicles (B34). */
  vehicles: VehiclesBalanceSchema,
  /** Outposts and fast travel (B38). */
  outposts: v.optional(OutpostsBalanceSchema),
  /** The campaign: relay masts, the Final Night, the rescue (B39). */
  campaign: v.optional(CampaignBalanceSchema),
  /** Survivors: roles, bunks, upkeep, neglect, injuries (B40). */
  survivors: v.optional(SurvivorsBalanceSchema),
  /** The wandering trader: visits, offers, trust (B41). */
  trader: v.optional(TraderBalanceSchema),
  /** Hazards: lightning, fire, warmth, toxic zones, the rain tank (B44). */
  hazards: v.optional(HazardsBalanceSchema),
  /** The full zombie roster: Crawler, Screamer and Bloater rules, roaming hordes, the radio's warnings (B45). */
  roster: v.optional(RosterBalanceSchema),
  /** Rekindle the Grid: substations, lines, lit zones and what they give, outages (B46). */
  grid: v.optional(GridBalanceSchema),
  /** Horde Tides: tides on the tile graph, lures, bridges, lookouts (B47). */
  tides: v.optional(TidesBalanceSchema),
  /** Signature sites: rooms, locks and keys, residents, the safe room (B48). */
  sites: v.optional(SitesBalanceSchema),
  /** The shipyard: the trawler's restoration, a stage a day (B49). */
  shipyard: v.optional(ShipyardBalanceSchema),
  /** Ranged weapons, throwables and mods (B50). */
  arsenal: v.optional(ArsenalBalanceSchema),
  /** Base levels 1–5, the safehouse and its pieces (B51). */
  levels: v.optional(LevelsBalanceSchema),
  /** The journal (notes, tapes, photos, stashes, the logbook) and daily and weekly challenges (B53). */
  journal: v.optional(JournalBalanceSchema),
  /** The open world: the map played, tile streaming and the world checks (B22). */
  world: WorldBalanceSchema,
  /** The day/night cycle (B12, GAME_PLAN §2). Phase lengths in real seconds at 1× speed. */
  time: v.strictObject({
    /** Day: scavenge (~7 min), 06:00 → 18:00 on the clock. */
    day: Positive,
    /** Dusk: build (~1.5 min), 18:00 → 20:00. */
    dusk: Positive,
    /** Night: defend (~4–5 min), 20:00 → 05:00. */
    night: Positive,
    /** Dawn: recover (~30 s), 05:00 → 06:00. */
    dawn: Positive,
    /** Dusk runs at this speed while build mode is open (B16 hooks in), so building doesn't eat the evening. */
    buildSlowdown: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
  }),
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
      /** A dodge or attack pressed this long before it's allowed still happens (input buffering, ~120 ms). */
      inputBuffer: NonNegative,
      /** Weapon (item id) Rook starts with. */
      startWeapon: Id,
      maxHealth: Positive,
      /** Seconds after going down before Rook is back on his feet (placeholder until survival rules, B14). */
      respawnTime: Positive,
      /** Seconds of invulnerability after getting up, so a waiting crowd can't pin him down. */
      respawnGrace: NonNegative,
    }),
    v.check((p) => p.walkSpeed < p.sprintSpeed && p.crouchSpeed < p.walkSpeed, 'speeds must be crouch < walk < sprint'),
    v.check((p) => p.dodgeIframes <= p.dodgeDuration, 'dodgeIframes must be ≤ dodgeDuration'),
    v.check((p) => p.dodgeCost <= p.staminaMax && p.sprintMinStamina <= p.staminaMax, 'costs must fit in staminaMax'),
  ),
  /** Inventory (B13): backpack and stash sizes, and what Rook starts with. */
  inventory: v.strictObject({
    backpackSlots: v.pipe(Count, v.maxValue(48)),
    stashSlots: v.pipe(Count, v.maxValue(240)),
    /** The stash is reachable within this distance of home, metres. */
    stashReach: Positive,
    /** Walk this close to a dropped bag to pick it up, metres. */
    bagPickup: Positive,
    /** Zombie drops (B20): a drop this close to another joins it; drops vanish after `dropLife` seconds. */
    dropMerge: Positive,
    dropLife: Positive,
    /** Starting backpack contents. */
    backpack: v.array(v.strictObject({ item: Id, count: Count })),
    /** Worn from the start (one item per slot; the start weapon is equipped separately). */
    worn: v.array(Id),
    /** Starting stash contents. */
    stash: v.array(v.strictObject({ item: Id, count: Count })),
    /** Items bound to quickbar keys 1–5 at the start ("" = empty). */
    quickbar: v.pipe(v.array(v.string()), v.maxLength(5)),
  }),
  /** Walls, repair and the backpack (B10). */
  base: v.strictObject({
    /** Wall HP restored per second while Rook holds the repair key. */
    repairRate: Positive,
    /** How close Rook must be to a wall to repair it, metres. */
    repairReach: Positive,
    /** A rebuilt (breached) segment comes back with this share of its HP. */
    rebuildFraction: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** Wall thickness, metres (the collider). */
    wallThickness: Positive,
    /** How much further (metres) the horde would walk rather than break through a wall. */
    wallCost: NonNegative,
  }),
  /** Zombie AI tuning (B09). Distances in metres, times in seconds. */
  ai: v.strictObject({
    /** Decisions per second for zombies near the player (staggered across zombies). */
    decisionHz: Positive,
    /** Full AI inside this distance from the player… */
    lodNear: Positive,
    /** …slower decisions (`farDecisionHz`) up to this distance; beyond it, just the idle wander. */
    lodFar: Positive,
    farDecisionHz: Positive,
    /** Zombies this close notice the player whatever way they face. */
    awareRadius: NonNegative,
    /** Sight range scale while the player is crouched (stealth). */
    crouchSightScale: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** Seconds a zombie keeps chasing the last place it saw or heard you. */
    memory: Positive,
    /** Score bonus that keeps the current target (hysteresis). */
    hysteresis: NonNegative,
    /** No progress toward the target for this long counts as stuck. */
    stuckTime: Positive,
    /** How long a stuck zombie sidesteps before trying again. */
    unstickTime: Positive,
    /** Keep-apart push between zombies (m/s at full overlap). */
    separation: NonNegative,
    /** Runners approach from the side at this offset (flanking), metres. */
    flankOffset: NonNegative,
    /** A Brute goes for a gate (B23) unless Rook is in sight closer than this, metres. */
    bruteEngage: Positive,
    /** Noise radius of footsteps while sprinting, metres. */
    sprintNoise: NonNegative,
    /** Flow fields cover this square around their goal (side, metres). */
    flowFieldSize: v.pipe(v.number(), v.integer(), v.minValue(16), v.maxValue(256)),
  }),
  /** Combat rules and feel (B08). */
  combat: v.strictObject({
    critMultiplier: v.pipe(v.number(), v.minValue(1)),
    /** Blunt weapons ignore this much of a target's armor; edged weapons take the full armor. */
    bluntArmorPierce: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    /** Seconds a knockback push lasts. */
    knockbackTime: Positive,
    /** Movement speed scale while swinging. */
    swingMoveScale: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    /** Swing timings scale when Rook is out of stamina ("slower swings"). */
    tiredSwingScale: v.pipe(v.number(), v.minValue(1)),
    /** Seconds a body stays before it's cleared. */
    corpseLinger: Positive,
    /** Bare-handed stats when the weapon breaks. */
    unarmed: v.strictObject({
      damage: Positive,
      range: Positive,
      arc: Positive,
      windup: Positive,
      cooldown: Positive,
      staminaCost: NonNegative,
      knockback: NonNegative,
      stagger: NonNegative,
    }),
    /** Feedback tiers (GAME_PLAN §6): camera trauma 0..1, hit-stop seconds, particle count at Full gore. */
    feedback: v.strictObject({
      small: v.strictObject({ trauma: Chance, hitStop: NonNegative, particles: v.pipe(v.number(), v.integer(), v.minValue(0)) }),
      medium: v.strictObject({ trauma: Chance, hitStop: NonNegative, particles: v.pipe(v.number(), v.integer(), v.minValue(0)) }),
      large: v.strictObject({ trauma: Chance, hitStop: NonNegative, particles: v.pipe(v.number(), v.integer(), v.minValue(0)) }),
    }),
  }),
  zombies: v.strictObject({
    /** Wander speed as a fraction of each zombie's chase speed. */
    wanderSpeedScale: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** Largest random heading change per tick while wandering, radians. */
    wanderTurn: NonNegative,
    /** The Drowned's speed × in water (wading depth or deeper) and out of it (B33). */
    drownedWater: Positive,
    drownedLand: Positive,
    /** Drowned lurking in each tile with wading-deep sea, marsh or flood water, out past home's ring (B33). */
    drownedPerTile: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
};

export type Item = v.InferOutput<typeof ItemSchema>;
export type Weapon = v.InferOutput<typeof WeaponSchema>;
export type Zombie = v.InferOutput<typeof ZombieSchema>;
export type LootTable = v.InferOutput<typeof LootTableSchema>;
export type SpawnGroup = v.InferOutput<typeof SpawnGroupSchema>;
export type Base = v.InferOutput<typeof BaseSchema>;
export type Night = v.InferOutput<typeof NightSchema>;
export type Balance = { [K in keyof typeof BALANCE_SCHEMAS]: v.InferOutput<(typeof BALANCE_SCHEMAS)[K]> };
export { LootableSchema, SiteSchema, type Lootable, type Site } from './scavenge';
export { StructureSchema, type Structure } from './build';
export { RecipeSchema, TechSchema, type Recipe, type Tech } from './crafting';
export { PerkSchema, type Perk, type Stat } from './progression';
export { type Part, type Vehicle, type VehicleStat } from './vehicles';
export { type Throw } from './arsenal';
export {
  MapSchema,
  OverlaySchema,
  type Overlay,
  type MapDef,
  type TileDef,
  type Prop,
  type PropKind,
  type StraightRoad,
  type WaterDef,
  type PierDef,
  type KitProp,
  type RegionDef,
  type DeckDef,
  type ZiplineDef,
} from './world';
