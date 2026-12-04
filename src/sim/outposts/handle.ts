import type { Content } from '../../content';
import type { Container } from '../inventory/containers';
import type { Simulation } from '../simulation';

export type OutpostDef = NonNullable<Content['balance']['outposts']>['spots'][number];

/** Why an outpost can't be claimed, or the trip can't be made (B38). */
export type OutpostRefusal = 'cost' | 'boat' | 'night' | 'here' | 'unknown' | 'late' | 'seated' | 'away';

/** Outposts as other modules see them (B38): build mode asks where they are, the map asks what's claimed. */
export interface Outposts {
  list(): readonly { def: OutpostDef; claimed: boolean }[];
  /**
   * Mobile outposts (B49: the trawler, once it goes): fast travel reaches them wherever they lie. Their
   * ids are `vehicle-<uid>`; they have no ground to build on and no camp (the bunk and the hold are aboard).
   */
  mobiles(): readonly { id: string; name: string; x: number; z: number }[];
  claimed(id: string): boolean;
  /** The claimed outpost whose ground (its square) holds (x, z), or null. */
  areaAt(x: number, z: number): OutpostDef | null;
  /** The outpost whose camp is within reach of (x, z), claimed or not, or null. */
  near(x: number, z: number): OutpostDef | null;
  /** Why the outpost near (x, z) can't be claimed now, or null (claimed ones: null). */
  why(x: number, z: number): OutpostRefusal | null;
  stash(id: string): Container | null;
  /** What holding E is doing now, and how far along (0..1). */
  holding(): { what: 'claim' | 'sleep'; progress: number } | null;
  /** Why fast travel to `to` ('home' or an outpost) can't happen now, or null. */
  travelWhy(to: string): OutpostRefusal | null;
  /** The trip's length in clock seconds. */
  travelSeconds(to: string): number;
  /** Where Rook is now as a travel node ('home', an outpost id) or null. */
  node(): string | null;
  version(): number;
}

const handles = new WeakMap<Simulation, Outposts>();
export function getOutposts(sim: Simulation): Outposts | undefined {
  return handles.get(sim);
}
export function setOutposts(sim: Simulation, o: Outposts): void {
  handles.set(sim, o);
}
