import * as v from 'valibot';
import { TOOLS } from './scavenge';

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/** What a part slot takes (B34, GAME_PLAN §13): the same kinds serve every vehicle (and boats, B36). */
const PART_KINDS = ['engine', 'drive', 'wheels', 'battery', 'tank', 'seat', 'cargo', 'ram', 'armor', 'lights'] as const;

/**
 * A vehicle's numbers (B34). Parts add to the vehicle's own: top `speed` km/h, `fuel` litres per km,
 * `tank` litres, `cargo` slots, `seats`, engine `noise` heard this far (metres), `ram` (0 none, 1
 * walkers, 2 runners too; Brutes always stop you), `armor` (share of damage kept off, 0..0.9) and
 * headlight reach `light` (metres).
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
  model: v.picklist(['bicycle', 'pickup']),
  base: VehicleStatsSchema,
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
  max: v.pipe(Count, v.maxValue(6)),
  /** A part's speed and ram count for this share at no durability left, rising to all of it when whole. */
  wornShare: v.pipe(v.number(), v.minValue(0), v.maxValue(1)),
  /** Stripping a donor: the tool needed, seconds holding interact, and how close Rook must be (metres). */
  strip: v.strictObject({ tool: v.picklist(TOOLS), hold: Positive, reach: Positive, noise: NonNegative }),
  vehicles: v.pipe(v.array(VehicleSchema), v.minLength(1)),
  donors: v.array(DonorSchema),
});

export type Vehicle = v.InferOutput<typeof VehicleSchema>;
export type Part = v.InferOutput<typeof PartSchema>;
