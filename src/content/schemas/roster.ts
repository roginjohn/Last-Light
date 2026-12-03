import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Night = v.pipe(v.number(), v.integer(), v.minValue(1));
const Range = v.pipe(
  v.tuple([Count, Count]),
  v.check(([a, b]) => a <= b, 'a range runs low to high'),
);

/**
 * The full zombie roster (B45, GAME_PLAN §7, mockup 10): what makes the Crawler, the Screamer and the
 * Bloater dangerous and what counters them, the roaming hordes on the map, and the radio's warnings
 * as the zombies change. Each type's body (health, speed, sight) is in `zombies/`; who comes on which
 * night is the director's (`balance/director.json`).
 */
export const RosterBalanceSchema = v.strictObject({
  /**
   * Crawlers hide (no model) and wait until Rook comes within `lunge` metres, then grab his legs: a
   * blow of × `grab` damage that holds him for `hold` seconds. Light on one (the flashlight, a
   * floodlight) or Scout within `nose` metres reveals it first; a revealed one only crawls and claws.
   */
  crawler: v.strictObject({ lunge: Positive, grab: Positive, hold: Positive, nose: Positive }),
  /**
   * A Screamer that sees Rook stops and draws breath for `windup` seconds, then shrieks: every zombie
   * within `radius` metres hunts him, and the noise carries that far (hordes hear it). Staggered or
   * killed first, it never shrieks; `cooldown` seconds before the next.
   */
  screamer: v.strictObject({ windup: Positive, radius: Positive, cooldown: Positive }),
  /**
   * A Bloater bursts when it dies: a toxic cloud `radius` metres across for `seconds`. Inside, Rook
   * takes `dps` a second unless he wears the `mask`; other zombies take `zombieDps`.
   */
  bloater: v.strictObject({ radius: Positive, seconds: Positive, dps: Positive, zombieDps: Positive, mask: Id }),
  /** The field guide marks a type met once one comes within `see` metres of Rook (seen, not hiding). */
  guide: v.strictObject({ see: Positive }),
  /**
   * Roaming hordes (GAME_PLAN §7): `count` of them, `size` zombies each, start at least `minFromHome`
   * metres out and never come within `keepOut` of home. They drift at `speed` m/s toward any noise
   * within `hear` metres (a Screamer's shriek, a horn), else between seeded waypoints. Within `near`
   * metres of Rook a horde takes bodies (`runners`, `crawlers`: shares of its zombies); past `far` it's
   * a dot on the map again. Spotted (within `spot` metres) it shows on the map. A horde wiped out
   * re-forms after `reform` days, far from Rook.
   */
  hordes: v.strictObject({
    count: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(8)),
    size: Range,
    speed: Positive,
    hear: Positive,
    near: Positive,
    far: Positive,
    spot: Positive,
    minFromHome: Positive,
    keepOut: Positive,
    runners: Share,
    crawlers: Share,
    reform: Count,
  }),
  /** The radio warns as the zombies change (GAME_PLAN §7): at dusk of each `night`, the line `id` (armor, packs, escorts). */
  evolve: v.array(v.strictObject({ night: Night, id: v.picklist(['armor', 'packs', 'escorts']) })),
});
