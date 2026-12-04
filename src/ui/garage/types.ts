/** A part Rook could fit in a slot (B34): one line per kind of part he has. */
export interface GarageChoice {
  item: string;
  name: string;
  /** 1–3. */
  quality: number;
  /** The best one's durability left, 0..1. */
  wear: number;
  count: number;
  /** What it adds ("+60 km/h · 2.5 L/km"). */
  detail: string;
  /** Why it can't be fitted now, or null. */
  reason: string | null;
}

/** One part slot (mockup 25's tiles). */
export interface GarageSlotView {
  id: string;
  name: string;
  /** The part in it, or null. */
  part: string | null;
  /** "V6 · salvaged" style detail, or what an empty slot needs. */
  detail: string;
  /** 1–3 bars filled, 0 when empty. */
  quality: number;
  /** Durability left, 0..1 (the bars' colour). */
  wear: number;
  required: boolean;
  /** "needs wiring": its tech isn't known yet. */
  locked: boolean;
  /** The lift is working on this slot: 0..1, else null. */
  working: number | null;
  choices: GarageChoice[];
  /** Why the fitted part can't be taken off now, or null. */
  removeReason: string | null;
  /** A fitted part that's worn (B35): why it can't be repaired now, or null; undefined when it's whole. */
  repairReason?: string | null;
}

export interface GarageVehicleView {
  uid: number;
  /** "Rusty" */
  name: string;
  /** "Pickup" */
  kind: string;
  /** The tab's second line ("restore · 24 slots"). */
  sub: string;
  /** 'PICKUP "RUSTY" · 7 / 9 PARTS' (shown in capitals by CSS). */
  title: string;
  slots: GarageSlotView[];
  stats: { label: string; value: string; warn?: boolean }[];
  /** Every required slot is filled. */
  ready: boolean;
  /** "Ready to drive" or what's missing. */
  status: string;
  /** A boat's launch spots to haul it to (B36); `here` where it is now. */
  hauls?: { launch: string; label: string; here: boolean }[];
  /**
   * Paint, decal and name (B49): the choices, what it wears now ('factory': as it came), what a coat
   * costs and whether that's on hand; null when it can't be repainted here (no station, away).
   */
  looks?: {
    paints: { id: string; name: string; color: string }[];
    decals: { id: string; name: string }[];
    paint: string;
    decal: string;
    cost: string;
    /** Why a new coat can't go on now (no paint can, no station, away), or null. */
    why: string | null;
  } | null;
}

/** The Garage tab (B34, mockup 25). */
export interface GarageView {
  heading: string;
  /** Shown instead of vehicles (none yet: how to get one). */
  empty: string | null;
  vehicles: GarageVehicleView[];
  /** Frames Rook has that could start a vehicle. */
  starts: { frame: string; label: string; reason: string | null }[];
  /** The lift's work. */
  job: { uid: number; slot: string; label: string; progress: number; left: string } | null;
  /** Fuel, wear and the night: the mockup's note. */
  note: string;
  /** Rook is away from home: the stash's parts aren't listed and lift work can't start. */
  away: boolean;
  /** Seconds of lift work to fit a part, to take one off, and to repair one; what a repair costs. */
  times: [number, number, number];
  repairCost: string;
}

export interface GarageActions {
  install(vehicle: number, slot: string, item: string): void;
  remove(vehicle: number, slot: string): void;
  cancel(): void;
  start(frame: string): void;
  repair(vehicle: number, slot: string): void;
  /** Hauls a boat to a launch spot (B36). */
  haul(uid: number, launch: string): void;
  /** A coat of paint and a decal (B49), and a new name (free). */
  look(uid: number, paint: string, decal: string): void;
  name(uid: number, name: string): void;
}
