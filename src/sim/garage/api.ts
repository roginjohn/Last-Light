import type { Vehicle } from '../../content/schemas';
import type { Donors } from './donors';
import type { Fitted, FullStats } from './stats';
import type { GarageJob, OwnedVehicle } from './types';

/**
 * Why a garage action can't happen: no garage, not at home, lift busy, no such vehicle or slot, the
 * wrong kind of part, made for another vehicle, its tech unknown, slot taken, empty, no such part on
 * hand, no room for a part taken off, no room for another vehicle, not a frame, nothing to repair.
 */
export type GarageRefusal =
  | 'garage'
  | 'dock'
  | 'home'
  | 'busy'
  | 'vehicle'
  | 'slot'
  | 'kind'
  | 'fits'
  | 'tech'
  | 'filled'
  | 'empty'
  | 'missing'
  | 'room'
  | 'max'
  | 'frame'
  | 'whole';

/** The garage as other modules see it (B34; its own module since B37, so the late-loaded garage's handle has a type without the code). */
export interface Garage {
  hasGarage(): boolean;
  /** The lift that builds this vehicle (the Garage, or the Dock for boats, B36) stands. */
  hasStation(vehicle: string): boolean;
  /** Where the (first standing) Garage is, or null. */
  garageAt(): { x: number; z: number; rot: 0 | 1 } | null;
  vehicles(): readonly OwnedVehicle[];
  defOf(vehicle: string): Vehicle | undefined;
  job(): Readonly<GarageJob> | null;
  stats(uid: number): FullStats | null;
  /** The required slots still empty (none: it drives). */
  missing(uid: number): string[];
  checkInstall(uid: number, slot: string, item: string): GarageRefusal | null;
  checkRemove(uid: number, slot: string): GarageRefusal | null;
  checkStart(frame: string): GarageRefusal | null;
  checkRepair(uid: number, slot: string): GarageRefusal | null;
  /** Another module changed a vehicle (driving moved it, burned fuel or wore a part, B35): views refresh. */
  changed(): void;
  /** Debug (B35): a vehicle of that kind with the given parts, added now. */
  adopt(vehicle: string, name: string, parts: Record<string, Fitted>): OwnedVehicle | null;
  /** How many of a part Rook can hand the lift now (the backpack, and the stash at home), and the best one's durability. */
  have(item: string): { count: number; best: number };
  knows(tech: string): boolean;
  /** Its paint's colour (B49), or undefined: as it came. */
  paintOf(uid: number): string | undefined;
  /** Why it can't be repainted (or given that decal) now: no such vehicle, paint or decal, or the cost isn't on hand. */
  checkLook(uid: number, paint: string, decal: string): GarageRefusal | null;
  /** Rook is at home: the stash's parts can be handed over and lift work started. */
  atHome(): boolean;
  donors: Donors;
  version(): number;
}
