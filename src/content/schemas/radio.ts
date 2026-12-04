import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Day = v.pipe(v.number(), v.integer(), v.minValue(1));
const Danger = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3));
const Range = v.pipe(
  v.tuple([NonNegative, NonNegative]),
  v.check(([a, b]) => a <= b, 'a range runs low to high'),
);

/**
 * Radio events (B25, GAME_PLAN §16): what a radio bench hears each morning. A weather report
 * always comes first; the rest are rolled from `table` by weight (seeded by the world and the day),
 * at most one of each kind.
 */
export const RadioBalanceSchema = v.strictObject({
  /** The structure that hears them: no standing bench, no radio. */
  bench: Id,
  /** Messages a morning, the weather report included. */
  messages: v.pipe(
    v.strictObject({ min: v.pipe(v.number(), v.integer(), v.minValue(1)), max: v.pipe(v.number(), v.integer(), v.minValue(1)) }),
    v.check((m) => m.min <= m.max, 'min must be ≤ max'),
  ),
  table: v.pipe(
    v.array(
      v.strictObject({
        id: Id,
        /** A supply drop (with its loot table), a horde warning for tonight, or a distress call (B40: a survivor to find). */
        kind: v.picklist(['drop', 'horde', 'distress']),
        weight: Positive,
        /** First day it can come. */
        from: Day,
        /** Loot table of the crate (drops). */
        loot: v.optional(Id),
        /** 1–3 dots on the radio card. */
        danger: Danger,
      }),
    ),
    v.minLength(1),
  ),
  drop: v.strictObject({
    /** The crate lands at a whole hour in this range (clock hours, during the day). */
    hours: Range,
    /** Seconds of holding interact to open it. */
    hold: Positive,
    reach: Positive,
    /** How far its landing is heard (metres): every zombie in range comes to look. */
    noise: Positive,
    /** Walkers already near it that the landing draws in, and how far out they start. */
    zombies: Range,
    ring: Range,
    sites: v.pipe(v.array(v.strictObject({ id: Id, name: v.string(), x: v.number(), z: v.number() })), v.minLength(1)),
  }),
  horde: v.strictObject({
    /** Tonight's threat budget is multiplied by this, and the horde comes from the warned side. */
    budget: v.pipe(v.number(), v.minValue(1)),
  }),
  weather: v.strictObject({
    /** Days the report covers, today included. */
    forecast: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(7)),
    /** The first kind is the calm default (day 1 is always it). */
    kinds: v.pipe(
      v.array(
        v.strictObject({
          id: Id,
          name: v.string(),
          weight: Positive,
          /** Zombie sight range ×. */
          sight: Positive,
          /** Water drain ×. */
          water: Positive,
          /** 0..1: how much haze the renderer draws. */
          haze: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
          /** Rain (B28): it falls on screen and waters every garden bed. */
          rain: v.optional(v.boolean(), false),
          /** Waves × on open water (B33: storms raise the sea; small boats will feel it, B36). */
          waves: v.optional(v.pipe(v.number(), v.minValue(0)), 1),
          /** A storm (B42): it flattens tall crops in the open, a stage a day; lightning strikes (B44). */
          storm: v.optional(v.boolean(), false),
          /** Every noise's reach × this (B44: rain and storms cover your steps). */
          noise: v.optional(Positive, 1),
          /** Wet weather (B44): fire can't spread, and you get wet (warmth drains faster). */
          wet: v.optional(v.boolean(), false),
          /** Smoke (B52, Harbor City): the haze is brown-grey ash from the fires, not white fog. */
          smoke: v.optional(v.boolean(), false),
        }),
      ),
      v.minLength(1),
    ),
  }),
});
