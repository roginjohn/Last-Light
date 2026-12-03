import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));

/**
 * The night director (B19, GAME_PLAN §2 and §7, balance/director.json). Night 1 is the hand-made
 * night in `nights/`; from night 2 the director builds each night from a budget of "threat points"
 * on a sawtooth: it climbs through each week of `period` nights to a Big Night, then drops back.
 */
export const DirectorBalanceSchema = v.pipe(
  v.strictObject({
    /** Seconds between one wave ending and the next (the next-wave card, the bell). */
    gap: Positive,
    /** Seconds of the night kept free after the last wave's timeout. */
    margin: NonNegative,
    budget: v.strictObject({
      /** Threat points of a night-1-sized night on the trend line. */
      first: Positive,
      /** The trend grows this much per night (GAME_PLAN §7: about 1.1–1.15×)… */
      growth: v.pipe(v.number(), v.minValue(1), v.maxValue(1.3)),
      /** …up to this many points (before the Big Night multiplier). */
      cap: Positive,
    }),
    /** Nights per sawtooth tooth: the last one is a Big Night. */
    period: v.pipe(v.number(), v.integer(), v.minValue(2), v.maxValue(14)),
    /** The first night of a tooth gets this share of the trend, rising to 1 by the Big Night. */
    floor: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** A Big Night's budget multiplier; it also brings the boss. */
    bigNight: v.pipe(v.number(), v.minValue(1), v.maxValue(4)),
    /** Zombie leading Big Nights. */
    boss: Id,
    /** Zombies the director may send: each from night `from`, taking `share` of the budget at `cost` points each. */
    roster: v.pipe(
      v.array(v.strictObject({ zombie: Id, from: v.pipe(v.number(), v.integer(), v.minValue(1)), share: Share, cost: Positive })),
      v.minLength(1),
    ),
    /** Zombies that change over time (B45, GAME_PLAN §7): from night `from`, `share` of the walkers come as `zombie` (scrap armor). */
    armor: v.optional(v.strictObject({ from: v.pipe(v.number(), v.integer(), v.minValue(1)), zombie: Id, share: Share })),
    /**
     * From night `from`, `zombie` comes in packs of
     * `size` (its count rounds up to whole packs, each pack from one spawn point).
     */
    packs: v.optional(
      v.strictObject({
        zombie: Id,
        from: v.pipe(v.number(), v.integer(), v.minValue(1)),
        size: v.pipe(v.number(), v.integer(), v.minValue(2)),
      }),
    ),
    /** From night `from`, the boss brings these escorts on Big Nights (B45). */
    escorts: v.optional(
      v.strictObject({
        from: v.pipe(v.number(), v.integer(), v.minValue(1)),
        spawns: v.array(v.strictObject({ zombie: Id, count: v.pipe(v.number(), v.integer(), v.minValue(1)) })),
      }),
    ),
    /** Waves per night: `normal`, then `late` from night `lateFrom`; Big Nights have `late`. */
    waves: v.strictObject({
      normal: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)),
      late: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5)),
      lateFrom: v.pipe(v.number(), v.integer(), v.minValue(1)),
    }),
    /** Most zombies one wave may send (the budget is trimmed to fit). */
    maxPerWave: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(300)),
    /** Share of a wave's walkers that come from the spawn point nearest the weakest wall. */
    focus: Share,
    /** Zombie health grows this much per night, up to `cap` times. */
    health: v.strictObject({ growth: v.pipe(v.number(), v.minValue(1), v.maxValue(1.2)), cap: v.pipe(v.number(), v.minValue(1)) }),
    /** A strong base draws a bigger horde: budget +`per100` per 100 defense rating, up to `max`. */
    rating: v.strictObject({ per100: NonNegative, max: NonNegative }),
    /** Noise draws them too: seconds Rook spent louder than `loud` metres during the day, at `perSecond` each, up to `max`. */
    noise: v.strictObject({ loud: Positive, perSecond: NonNegative, max: NonNegative }),
    /** Ringing the bell calls the next wave early, for `xpBonus` more XP from it (XP arrives in B20). */
    bell: v.strictObject({ xpBonus: NonNegative }),
    /** A breach costs twice: stations within `radius` lose `stationDamage` of their HP, and the dawn bonus drops `dawnPenalty` per breach. */
    breach: v.strictObject({ stationDamage: Share, radius: Positive, dawnPenalty: Share }),
    /**
     * The siege simulation (B38, ADR 0043): further than `away` metres from home when a wave comes,
     * Rook isn't there to fight it, so it's simulated (crowd, detour, lane, step: the model's knobs,
     * calibrated against real nights); `hunters` of each wave come for Rook where he is instead.
     */
    siege: v.strictObject({
      away: Positive,
      crowd: Positive,
      detour: Positive,
      lane: Positive,
      step: Positive,
      spill: Share,
      gap: Positive,
      turn: Positive,
      hunters: Share,
      ring: Positive,
    }),
  }),
  v.check((d) => d.roster.some((r) => r.from <= 1), 'at least one roster zombie must be there from night 1'),
);
