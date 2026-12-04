import type { Stack } from '../inventory/containers';
import type { Fitted } from './stats';

/** A vehicle kept at home (B34). `uid` is stable for the game; parts are by slot id. */
export interface OwnedVehicle {
  uid: number;
  vehicle: string;
  name: string;
  parts: Record<string, Fitted>;
  /** Where it's parked (B35); left out, it's at home by the Garage. */
  at?: { x: number; z: number; rot: number };
  /** Litres in its tank (B35). */
  fuel: number;
  /** The trailer hitched behind it (its uid, B35). */
  tow?: number;
  /** What's in its cargo space, slot by slot (B36). */
  cargo?: (Stack | null)[];
  /** A boat tied up at a mooring (B36): it doesn't drift. */
  moored?: boolean;
  /** Its paint and decal (B49; left out, it's as it came). */
  look?: { paint: string; decal: string };
  /** Net hauls taken today, and the day they were counted (B49: a trawler's winch). */
  hauls?: { day: number; n: number };
}

/** The lift's work: fitting a part (taken from Rook's things already), taking one off, or repairing one (B35). */
export interface GarageJob {
  uid: number;
  slot: string;
  kind: 'install' | 'remove' | 'repair';
  item: string;
  durability: number;
  /** Seconds done of `time`. */
  progress: number;
  time: number;
  /** A part taken off waits here until the stash or the backpack has room. */
  blocked: boolean;
}
