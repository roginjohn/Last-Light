import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Chance = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
/** A multiplier a mod applies: never zero, never more than triple. */
const Factor = v.pipe(v.number(), v.gtValue(0), v.maxValue(3));

/**
 * What a ranged weapon fires (B50, GAME_PLAN §6). `damage`, `range`, `windup` (the draw) and
 * `cooldown` (time between shots) are the weapon's own fields; `noise` is the shot's reach.
 */
export const ShotSchema = v.strictObject({
  /** The ammo item one shot uses. */
  ammo: Id,
  /** Projectiles per shot (a shotgun's pellets), each with the weapon's damage. */
  pellets: v.optional(v.pipe(Count, v.maxValue(12)), 1),
  /** Full spread of the shot, degrees. */
  spread: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(60)), 0),
  /** Projectile speed, m/s. */
  speed: Positive,
  /** Chance a spent arrow, bolt or pebble can be picked up where it stopped. */
  recover: v.optional(Chance, 0),
  /** Extra bodies a projectile passes through after the first. */
  pierce: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4)), 0),
  /** Share of a target's armor it ignores. */
  armorPierce: v.optional(Chance, 0),
  /** A firearm: loud, its ammo rare (the HUD and the silencer). */
  gun: v.optional(v.boolean(), false),
});

/**
 * A throwable (B50): thrown toward the aim, up to `range` metres; what happens where it lands.
 * lure: one noise there (a bottle); cracker: noise every half second for `time` seconds;
 * fire: a burning patch of `radius` doing `damage` a second for `time` seconds (a molotov);
 * blast: after `fuse` seconds, `damage` falling off over `radius` (a pipe bomb).
 */
export const ThrowSchema = v.strictObject({
  kind: v.picklist(['lure', 'cracker', 'fire', 'blast']),
  range: Positive,
  /** Noise radius where it lands (each crack for a cracker; the bang for a blast), metres. */
  noise: NonNegative,
  radius: v.optional(NonNegative, 0),
  damage: v.optional(NonNegative, 0),
  time: v.optional(NonNegative, 0),
  fuse: v.optional(NonNegative, 0),
});

/**
 * A weapon mod (B50): applied by using it with a weapon it fits in hand. One of each mod per
 * weapon; applying it again replaces it. A mod with `shots` wears out (a silencer).
 */
export const ModSchema = v.strictObject({
  /** The weapons (ids) it fits. */
  fits: v.pipe(v.array(Id), v.minLength(1)),
  /** × damage (nails). */
  damage: v.optional(Factor),
  /** × stamina per swing or draw (grip tape). */
  stamina: v.optional(Factor),
  /** × range (a scope). */
  range: v.optional(Factor),
  /** + crit chance (a scope). */
  crit: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(0.5))),
  /** × noise of each shot (a silencer). */
  noise: v.optional(Factor),
  /** Shots before it's worn out (a silencer); lasts as long as the weapon when left out. */
  shots: v.optional(Count),
});

/** Ranged combat and throwing rules (balance/arsenal.json). */
export const ArsenalBalanceSchema = v.strictObject({
  /** Half-angle of the cone a shot snaps to the nearest zombie in, degrees (aim help). */
  assistCone: v.pipe(v.number(), v.minValue(0), v.maxValue(45)),
  /** With no aim (touch, no drag), the cone searched ahead of Rook for a target, degrees. */
  autoCone: v.pipe(v.number(), v.minValue(0), v.maxValue(90)),
  /** Movement speed scale while drawing or firing. */
  moveScale: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
  /** Throws: flight speed (m/s), the shortest throw, a throw's distance with no aim, and its stamina. */
  throwSpeed: Positive,
  throwMin: Positive,
  throwDefault: Positive,
  throwStamina: NonNegative,
  /** Seconds between throws. */
  throwCooldown: Positive,
  /** A blast hurts Rook too, by this share, inside its radius. */
  selfBlast: Chance,
  /** Fire's damage to Rook standing in it, per second. */
  selfFire: NonNegative,
  /** Knockback of a blast at its centre, metres. */
  blastKnockback: NonNegative,
});

export type Throw = v.InferOutput<typeof ThrowSchema>;
