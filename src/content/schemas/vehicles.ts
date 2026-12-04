import * as v from 'valibot';
import { TOOLS } from './scavenge';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/** What a part slot takes (B34, GAME_PLAN §13): the same kinds serve every vehicle (and boats, B36; B49: sails, winches, hooks, cabins). */
const PART_KINDS = [
  'engine',
  'drive',
  'wheels',
  'battery',
  'tank',
  'seat',
  'cargo',
  'ram',
  'armor',
  'lights',
  'hull',
  'oars',
  'sail',
  'winch',
  'hook',
  'cabin',
] as const;

/**
 * A vehicle's numbers (B34). Parts add to the vehicle's own: top `speed` km/h, `fuel` litres per km,
 * `tank` litres, `cargo` slots, `seats`, engine `noise` heard this far (metres), `ram` (0 none, 1
 * walkers, 2 runners too; Brutes always stop you), `armor` (share of damage kept off, 0..0.9) and
 * headlight reach `light` (metres). B49 adds a boat's `sail` (km/h under sail with the wind behind it), a
 * net winch's `haul` (fish per haul) and a salvage hook's `salvage` (share of a search's time saved from the seat).
 */
const VehicleStatsSchema = v.strictObject({
  speed: v.optional(NonNegative),
  fuel: v.optional(NonNegative),
  tank: v.optional(NonNegative),
  cargo: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  seats: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  noise: v.optional(NonNegative),
  ram: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2))),
  armor: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(0.9))),
  light: v.optional(NonNegative),
  sail: v.optional(NonNegative),
  haul: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  salvage: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(0.9))),
});
export type VehicleStat = keyof v.InferOutput<typeof VehicleStatsSchema>;

/**
 * A vehicle part (an item's `part`, B34): the slot kind it fills, the vehicles it fits, its quality
 * (1 rough … 3 good) and its durability when whole. The item's wear holds what's left of it.
 */
export const PartSchema = v.strictObject({
  kind: v.picklist(PART_KINDS),
  fits: v.pipe(v.array(Id), v.minLength(1)),
  quality: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3)),
  durability: Count,
  stats: VehicleStatsSchema,
});

/** One part slot on a vehicle: the kind of part it takes; required slots must be filled before it drives. */
const SlotSchema = v.strictObject({
  id: Id,
  name: Name,
  kind: v.picklist(PART_KINDS),
  required: v.boolean(),
  /** A tech node that must be known to fit this slot (lights need Electrics: "needs wiring"). */
  tech: v.optional(Id),
});

/**
 * A vehicle (B34, GAME_PLAN §13): crafted from a frame item (the bicycle) or restored from a donor
 * found in the world (the pickup). Its parts go in slots on the Garage lift.
 */
const VehicleSchema = v.strictObject({
  id: Id,
  name: Name,
  obtained: v.picklist(['craft', 'restore']),
  /** Crafted vehicles: the frame item that starts one on the lift. */
  frame: v.optional(Id),
  model: v.picklist(['bicycle', 'pickup', 'motorbike', 'trailer', 'raft', 'rowboat', 'motorboat', 'van', 'armored-truck', 'trawler']),
  /** The station whose lift builds it (B36: boats at the Dock); the Garage when left out. */
  station: v.optional(Id),
  /** A boat's launch spot when it's first put in the water (B37: the motorboat at Gull Bay); the first when left out. */
  launch: v.optional(Id),
  /** A mobile outpost (B49: the trawler): once it goes, fast travel reaches it wherever it lies. */
  outpost: v.optional(v.boolean(), false),
  base: VehicleStatsSchema,
  /** How it drives (B35): see HandlingSchema. */
  handling: v.optional(
    v.strictObject({
      /** Kilograms: ramming pushes through lighter things and stops against heavier ones. */
      mass: Positive,
      /** Body size, metres (its collider, and how far in front it hits). */
      length: Positive,
      width: Positive,
      /** Front to rear axle, metres: a longer one turns wider. */
      wheelbase: Positive,
      /** m/s² of acceleration at full throttle, and of braking. */
      accel: Positive,
      brake: Positive,
      /** Greatest steering angle, radians. */
      steer: v.pipe(v.number(), v.gtValue(0), v.maxValue(1.2)),
      /** How fast sideways sliding dies away (per second): higher grips harder. */
      grip: Positive,
      /** Top speed in reverse, as a share of the forward one. */
      reverse: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
      /** Top speed off the road, as a share (all-terrain wheels raise it, B35). */
      offroad: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
      /** Rook rides on it, seen (bicycle, motorbike), rather than shut inside (pickup): zombies can reach him. */
      exposed: v.optional(v.boolean(), false),
      /** A boat (B36): it floats, needs water at least this deep (metres) and runs aground in less. */
      draft: v.optional(Positive),
      /** Rowed (B36): Rook's stamina per second at full stroke; with none left it creeps at a third. */
      row: v.optional(NonNegative),
      /** Where on the sea it may go (B37): 'calm' only when the waves are low (a rowboat), 'open' always; left out, never. */
      sea: v.optional(v.picklist(['calm', 'open'])),
      /** Its top speed whatever the engine (B49: the van and the armored truck are slow), km/h. */
      top: v.optional(Positive),
      /** A bed aboard (B49: the van, the trawler): stopped at dusk or night, holding E sleeps through to dawn. */
      bed: v.optional(v.boolean(), false),
    }),
  ),
  /** Towed, never driven (the trailer, B35): its cargo adds to the vehicle that tows it. */
  towed: v.optional(v.boolean(), false),
  slots: v.pipe(v.array(SlotSchema), v.minLength(1)),
  description: v.pipe(v.string(), v.maxLength(160)),
});

/** A donor chassis in the world (B34): strip it with a wrench and it's hauled onto the Garage lift. */
const DonorSchema = v.strictObject({
  id: Id,
  vehicle: Id,
  /** The name it keeps ("Rusty"). */
  name: Name,
  /** Where it's found (shown on the map), and where it sits. */
  place: Name,
  x: v.number(),
  z: v.number(),
  rot: v.optional(v.number(), 0),
  /** Parts still on it, with what's left of each (share of its durability). */
  parts: v.optional(v.array(v.strictObject({ slot: Id, item: Id, wear: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)) })), []),
});

/** The Garage and vehicles (balance/vehicles.json, B34). */
export const VehiclesBalanceSchema = v.strictObject({
  /** The Garage station (a structure of kind "station"). */
  garage: Id,
  /** Seconds of lift work to fit a part, and to take one off. */
  install: Positive,
  remove: Positive,
  /** Noise radius of a finished fitting (wrenches and hammers), metres. */
  noise: NonNegative,
  /** Most vehicles kept at home. */
  max: v.pipe(Count, v.maxValue(12)),
  /** A part's speed and ram count for this share at no durability left, rising to all of it when whole. */
  wornShare: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Repairing a part on the lift (B35): what it costs, the share of its durability it gives back, and the seconds of work. */
  repair: v.strictObject({
    cost: v.array(v.strictObject({ item: Id, count: Count })),
    share: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    time: Positive,
  }),
  /** Stripping a donor: the tool needed, seconds holding interact, and how close Rook must be (metres). */
  strip: v.strictObject({ tool: v.picklist(TOOLS), hold: Positive, reach: Positive, noise: NonNegative }),
  vehicles: v.pipe(v.array(VehicleSchema), v.minLength(1)),
  donors: v.array(DonorSchema),
  /**
   * Boats (B36): launch spots (a boat built at the Dock is put in the water at its own, or the first; the
   * Garage tab hauls it between them) and the moorings where a boat tied up stays put. Elsewhere an
   * empty boat drifts with the river, or the wind on still water.
   */
  water: v.strictObject({
    /** `sea`: on the sea (B37), so only boats made for it are hauled there. */
    launches: v.array(
      v.strictObject({
        id: Id,
        name: Name,
        x: v.number(),
        z: v.number(),
        rot: v.optional(v.number(), 0),
        sea: v.optional(v.boolean(), false),
      }),
    ),
    moorings: v.array(v.strictObject({ id: Id, name: Name, x: v.number(), z: v.number() })),
    /** Within this distance of a mooring a boat left there is tied up, metres. */
    moor: Positive,
    /** Drift of an untied boat, m/s, along the river or with the wind (still water). */
    drift: NonNegative,
    /** The wind's direction on still water, radians (0 = +z). */
    wind: v.number(),
    /** How far waves rock a boat, radians at waves × 1 (storms raise it, B37 capsizes), and how fast it settles. */
    roll: NonNegative,
    settle: Positive,
    /** The sea is calm (B37: a rowboat may go out) while the weather's waves are at most this. */
    calm: Positive,
  }),
  /**
   * Paint, decals and a name (B49, GAME_PLAN §13.4): a colour or a decal costs `cost`; a new name is free.
   * The first paint is how it comes.
   */
  looks: v.optional(
    v.strictObject({
      cost: v.array(v.strictObject({ item: Id, count: Count })),
      paints: v.pipe(
        v.array(
          v.strictObject({
            id: Id,
            name: Name,
            color: v.pipe(v.string(), v.regex(/^#[0-9a-fA-F]{6}$/)),
            /** A cosmetic that must be earned before this paint is offered (B53: a challenge reward). */
            cosmetic: v.optional(Id),
          }),
        ),
        v.minLength(1),
      ),
      decals: v.pipe(v.array(v.strictObject({ id: Id, name: Name })), v.minLength(1)),
    }),
  ),
  /**
   * Aboard (B49): holding E in a vehicle with a bed sleeps (`sleep` seconds); a boat with a net winch,
   * stopped over water at least `depth` deep by day, hauls its net (`hold` seconds, up to `daily` hauls a
   * day; each wears the winch by `wear`).
   */
  aboard: v.optional(
    v.strictObject({
      sleep: Positive,
      winch: v.strictObject({ hold: Positive, depth: Positive, daily: Count, wear: NonNegative }),
    }),
  ),
  /** Driving (B35). */
  drive: v.strictObject({
    /** How close Rook must be to get in, refuel or hitch, metres. */
    reach: Positive,
    /** The item poured into tanks, litres per unit, and seconds to pour one. */
    fuel: Id,
    /** Other items poured in like fuel (B42: biodiesel). */
    also: v.optional(v.array(Id), []),
    litres: Positive,
    pour: Positive,
    /** Litres an hour a running engine burns standing still. */
    idle: NonNegative,
    /** A running engine is heard every `noiseEvery` seconds, at its noise × (idleNoise … 1 at top speed). */
    noiseEvery: Positive,
    idleNoise: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
    /** The horn: heard this far, at most once per `hornEvery` seconds (a lure). */
    horn: NonNegative,
    hornEvery: Positive,
    /** Ramming: below `ramMin` m/s a zombie is only pushed; above, it takes `ramDamage` per m/s (scaled by the mass ratio and the ram level). */
    ramMin: Positive,
    ramDamage: Positive,
    /** Ram levels: damage × this per level; part wear per hit ÷ (1 + level). */
    ramBonus: NonNegative,
    /** Durability lost: per km driven (engine and wheels), per m/s of a hit (front parts), and per zombie blow. */
    wearPerKm: NonNegative,
    wearPerHit: NonNegative,
    wearPerBlow: NonNegative,
    /** Hitting the world faster than this (m/s) wears the front parts. */
    crashMin: Positive,
    /** Headlights: their cone's half-angle (radians) and the speed multiplier for zombies caught in it. */
    lightAngle: v.pipe(v.number(), v.gtValue(0), v.maxValue(1.5)),
    lightSlow: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    /** A trailer behind: acceleration × `towAccel`, fuel use × `towFuel`; the hitch is this far behind the towing vehicle's centre. */
    towAccel: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)),
    towFuel: v.pipe(v.number(), v.minValue(1)),
    /** Parked outside: within this distance of a standing Garage a vehicle is safe at night; elsewhere each night hour wears every part by `nightWear`. */
    safe: Positive,
    nightWear: NonNegative,
  }),
});

export type Vehicle = v.InferOutput<typeof VehicleSchema>;
export type Part = v.InferOutput<typeof PartSchema>;
