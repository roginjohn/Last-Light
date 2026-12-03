import * as v from 'valibot';

const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));

/** What using an item does (B16): food and water restore needs, medicine heals or cures infection. */
export const UseEffectSchema = v.pipe(
  v.strictObject({
    food: v.optional(Positive),
    water: v.optional(Positive),
    health: v.optional(Positive),
    /** Cures infection (Hard mode). */
    cures: v.optional(v.boolean()),
    /** Fishing gear used from the inventory (B43): set a fish trap at the shore, or throw a cast net. */
    fish: v.optional(v.picklist(['trap', 'net'])),
    /** Horde Tides (B47): set down a lure (a firework, a looping radio, a pumpkin pile), or a charge at a bridge. */
    tide: v.optional(v.picklist(['firework', 'radio', 'pile', 'charge'])),
  }),
  v.check((u) => !!(u.food || u.water || u.health || u.cures || u.fish || u.tide), 'a use effect must do something'),
);

const Need = v.strictObject({
  /** Full meter. */
  max: Positive,
  /** Points lost per second at rest (more while active, `activeDrain`). */
  drain: Positive,
  /** Where a new game starts. */
  start: NonNegative,
  /** Health lost per second while this need is empty. Slow on purpose: never an instant death. */
  emptyDamage: Positive,
});

/**
 * Survival (B16, GAME_PLAN §5): needs that matter but don't nag. Graded consequences: a warning at
 * `warnAt`, stamina stops regenerating below `staminaStopAt`, slow health loss at empty.
 */
export const SurvivalBalanceSchema = v.pipe(
  v.strictObject({
    food: Need,
    water: Need,
    /** Drain multiplier while sprinting, swinging, dodging or working. */
    activeDrain: v.pipe(v.number(), v.minValue(1)),
    /** Below this share of max a need warns (HUD and feed). */
    warnAt: Share,
    /** Below this share of max stamina stops regenerating. */
    staminaStopAt: Share,
    /** Health regenerates while both needs are at least `needs` (share of max) and Rook hasn't been hurt for `calm` seconds. */
    regen: v.strictObject({ rate: Positive, needs: Share, calm: NonNegative }),
    /** Getting back up after going down, needs are at least this share of max. */
    respawnFloor: Share,
    /** Hard mode's infection: a zombie hit infects with `chance`; `time` seconds later health starts draining at `damage`/s until cured. */
    infection: v.strictObject({ chance: Share, time: Positive, damage: Positive }),
  }),
  v.check((s) => s.staminaStopAt < s.warnAt, 'stamina stops after the warning, not before'),
);
