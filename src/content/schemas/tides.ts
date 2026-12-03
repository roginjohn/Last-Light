import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Share = v.pipe(v.number(), v.minValue(0), v.maxValue(1));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Cost = v.array(v.strictObject({ item: Id, count: Count }));

/**
 * A lure (GAME_PLAN §15.2): a tide whose centre is within `pull` metres while it sounds (or smells)
 * turns toward it and walks there, even after it stops. It lasts `seconds`; every `noiseEvery`
 * seconds it makes a noise `noise` metres wide on the board, so nearby zombies come too (0: silent).
 */
const LureSchema = v.strictObject({ pull: Positive, seconds: Positive, noise: NonNegative, noiseEvery: Positive });

/**
 * Horde Tides (B47, GAME_PLAN §15.2, mockup 29): crowds of 100–300 that move like weather across the
 * map's tile graph, about two tiles a day. You can't kill a tide, but you can steer it: lures pull
 * it, rivers stop it (it crosses only at bridges), a blown bridge cuts the way, and at night lit grid
 * zones draw it. A tide that reaches home is tonight's horde. Within `near` metres of Rook it takes bodies.
 */
export const TidesBalanceSchema = v.strictObject({
  /** Tides on the map at once, from day `from`. */
  count: Count,
  from: Count,
  /** Zombies in a new tide (whole range). */
  size: v.tuple([Count, Count]),
  /** Tiles walked per game day along the graph (a tile is the map's tile size). */
  tilesPerDay: Positive,
  /** A new tide starts at least this many metres from home. */
  minFromHome: Positive,
  /** Chance a tide's next wander leads it to home rather than across the map. */
  homeChance: Share,
  /** A wiped-out or spent tide (it struck home) forms again this many days later, far away. */
  reform: Count,
  /** The graph: a tide keeps to ground shallower than `maxDepth` metres (the river stops it but for bridges); edges along a road (within `road` m) cost × `roadCost`. */
  graph: v.strictObject({ maxDepth: Positive, road: Positive, roadCost: Positive }),
  /** Within `near` metres of Rook a tide takes up to `bodies` zombies (`runners`, `crawlers`: shares), topped up every `refill` seconds; past `far` they melt back into it. */
  bodies: v.strictObject({
    near: Positive,
    far: Positive,
    max: Count,
    spread: Positive,
    refill: Positive,
    runners: Share,
    crawlers: Share,
  }),
  /** Rook sees a tide within `spot` metres: it shows on the map, with where it's heading. */
  spot: Positive,
  /**
   * Home: a tide within `reach` metres of home camps there; that night it is the horde (the night's
   * budget × 1 + size / `perBudget`, at most `maxBudget`, from the spawn point facing it).
   */
  home: v.strictObject({ reach: Positive, perBudget: Positive, maxBudget: Positive }),
  /** At dusk and night a lit grid zone whose middle is within `glow` metres draws a tide (B46's trade-off). */
  glow: Positive,
  /** A tide passing through a tile sweeps its day roamers along: that tile has × `roamers` of them for `days` days. */
  sweep: v.strictObject({ roamers: Share, days: Count }),
  /** A tide that reached a lure (or the nearest it could get) mills there `linger` seconds, then wanders on. */
  linger: Positive,
  /** At most this many lures out at once (the oldest goes quiet). */
  maxLures: Count,
  /** Lures: placed from the inventory (`item`), or rigged (the car alarm: E at a searched car with `cost`); a vehicle's horn is heard `horn.pull` metres off. */
  lures: v.strictObject({
    firework: v.strictObject({ ...LureSchema.entries, item: Id }),
    radio: v.strictObject({ ...LureSchema.entries, item: Id }),
    pile: v.strictObject({ ...LureSchema.entries, item: Id }),
    alarm: v.strictObject({ ...LureSchema.entries, cost: Cost, hold: Positive, reach: Positive }),
    horn: v.strictObject({ pull: Positive, seconds: Positive }),
  }),
  /**
   * Bridges: piers that cross the river (by id). A charge (`charge.item`, used within `charge.reach`
   * metres of the deck) blows after `charge.fuse` seconds: the deck is gone (Rook within `charge.blast`
   * metres takes `charge.damage`), and the tide graph loses that crossing. Rook rebuilds it holding E
   * at either end (`rebuild`).
   */
  bridges: v.array(v.strictObject({ id: Id, name: v.string() })),
  charge: v.strictObject({ item: Id, reach: Positive, fuse: Positive, blast: Positive, damage: NonNegative, noise: Positive }),
  rebuild: v.strictObject({ cost: Cost, hold: Positive, reach: Positive, noise: Positive }),
  /** Lookouts (the watchtower): hold E at one for `hold` seconds to spot every tide within `range` metres. */
  lookouts: v.array(v.strictObject({ id: Id, name: v.string(), x: v.number(), z: v.number(), range: Positive })),
  lookout: v.strictObject({ hold: Positive, reach: Positive }),
});
