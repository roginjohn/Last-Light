import * as v from 'valibot';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));
const Hex = v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/));

/**
 * A buildable structure (B17, GAME_PLAN §8.1): a 2 m wall or gate segment of one tier. `next` is
 * the tier it upgrades to (wood → scrap → concrete → reinforced). Crafting stations (B18) are
 * structures too: placed on the same grid, with a model and a deeper footprint. So are power pieces,
 * floodlights and traps (B23): power and lights are solid like stations; traps lie on the ground and
 * only zombies set them off.
 */
export const StructureSchema = v.strictObject({
  id: Id,
  name: Name,
  /**
   * Walls block everyone; gates let Rook through (zombies must break them); stations craft (B18);
   * power pieces make, store or carry power, lights light the ground at night, traps hurt or warn (B23);
   * garden beds grow crops (B28): on the ground like traps, nobody is blocked by them.
   */
  kind: v.picklist(['wall', 'gate', 'station', 'power', 'light', 'trap', 'bed', 'yard']),
  /** 1 = wood … 4 = reinforced. */
  tier: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(4)),
  hp: Positive,
  /** Paid from the backpack, then the stash. Demolishing refunds `build.refund` of it. */
  cost: v.pipe(v.array(v.strictObject({ item: Id, count: Count })), v.minLength(1)),
  /** The structure this upgrades to (same kind, next tier), paying that one's cost. */
  next: v.optional(Id),
  /** Tint of the barricade model for this tier (stations: the accent colour). */
  tint: Hex,
  /** Every piece that isn't a wall or gate: the model drawn, and the footprint's depth across the 2 m length, metres. */
  model: v.optional(
    v.picklist([
      'workbench',
      'sawhorse',
      'kitchen',
      'radio',
      'smoker',
      'generator',
      'solar',
      'battery',
      'floodlight',
      'spikes',
      'barbed',
      'tripwire',
      'bed',
      'garage',
      'dock',
      'bunk',
      'field',
      'greenhouse',
      'compost',
      'oil-press',
      'seed-store',
      'scarecrow',
      'sprinkler',
      'cleaning-table',
      'lightning-rod',
      'forge',
      // B51: base levels' pieces and decor.
      'bunkhouse',
      'watchtower',
      'med',
      'bench',
      'flag',
      'planter',
      'string-lights',
      'picnic-table',
      'chimes',
      // B53: journal set rewards.
      'frame',
      'stone',
      'sign',
      'board',
      'shelf',
      'bell',
    ]),
  ),
  depth: v.optional(v.pipe(v.number(), v.gtValue(0), v.maxValue(2))),
  /** The build menu tab it shows on, when not its kind's (B44: the lightning rod, a yard piece, under Light & power). */
  tab: v.optional(v.picklist(['station', 'trap', 'power', 'bed', 'decor'])),
  /** The base level it needs (B51: the bunkhouse and watchtower at 3, decor and the med station sooner). */
  level: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(5))),
  /** A tech node that must be known to build it (B18). */
  tech: v.optional(Id),
  /** A journal set that must be complete before it can be built (B53: a set's decor reward). */
  set: v.optional(Id),
  /**
   * Power pieces (B23): a generator makes `watts` while it has fuel; solar makes `watts` in daylight;
   * a battery stores `capacity` joules and gives or takes up to `watts`; a light draws `watts`.
   */
  power: v.optional(
    v.strictObject({
      role: v.picklist(['generator', 'solar', 'battery', 'load']),
      watts: Positive,
      capacity: v.optional(Positive),
    }),
  ),
  /** Lights (B23): the radius lit on the ground, metres. */
  light: v.optional(v.strictObject({ radius: Positive })),
  /**
   * Traps (B23): a spike strip hurts each zombie that crosses it (`damage` per crossing); barbed wire
   * slows zombies inside it to `slow` and hurts `damage` per second; a tripwire sounds an alarm.
   * Each spends one of its `uses` per zombie and then needs rearming (hold interact) for `rearm`.
   */
  trap: v.optional(
    v.strictObject({
      effect: v.picklist(['spike', 'barbed', 'alarm']),
      damage: v.optional(NonNegative, 0),
      slow: v.optional(v.pipe(v.number(), v.gtValue(0), v.maxValue(1)), 1),
      uses: Count,
      rearm: v.array(v.strictObject({ item: Id, count: Count })),
    }),
  ),
  description: v.pipe(v.string(), v.maxLength(160)),
});

/** Building rules (balance/build.json). */
export const BuildBalanceSchema = v.strictObject({
  /** Segment length, metres (walls snap end to end on a 1 m grid). */
  segment: Positive,
  /** Building is allowed within this distance of home (centre of the piece), metres. */
  radius: Positive,
  /** Share of a structure's cost given back on demolishing. */
  refund: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Noise radius when a piece goes up or is upgraded (zombies hear building). */
  noise: NonNegative,
  /** Defense rating: points per 100 HP of standing walls and gates. */
  ratingPerHp: Positive,
});

/** Power, lights and traps (balance/power.json, B23). */
export const PowerBalanceSchema = v.strictObject({
  /** Pieces within this distance of each other are wired together (cables are drawn between them), metres. */
  cableRange: Positive,
  /** The item a generator burns, and how much its tank holds (units of that item). */
  fuel: Id,
  /** Other items a generator burns like fuel (B42: biodiesel). */
  also: v.optional(v.array(Id), []),
  tank: Positive,
  /** Fuel a generator burns per second at full output (it burns `idle` of that whenever it runs). */
  burn: Positive,
  idle: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Seconds to pour one unit of fuel in (hold interact at the generator). */
  pourTime: Positive,
  /** How far Rook reaches to refuel or rearm, metres. */
  reach: Positive,
  /** A running generator is heard this far, once a second. */
  noise: NonNegative,
  /** Solar output by phase (share of its watts). */
  sun: v.strictObject({
    day: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    dusk: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    night: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    dawn: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  }),
  /** Lights are on in these phases. */
  lightsOn: v.array(v.picklist(['day', 'dusk', 'night', 'dawn'])),
  /** A zombie in a lit area moves at this share of its speed (the flashlight's beam has its own). */
  lightSlow: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
  /** Seconds before the same spike strip can hurt the same zombie again. */
  spikeCooldown: Positive,
  /** Seconds to rearm a trap (hold interact). */
  rearmTime: Positive,
  /** Defense rating points per armed trap and per lit light. */
  ratingPerTrap: NonNegative,
  ratingPerLight: NonNegative,
});

export type Structure = v.InferOutput<typeof StructureSchema>;
