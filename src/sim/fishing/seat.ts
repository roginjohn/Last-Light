import type { Simulation } from '../simulation';

/** Whether E from a boat's seat is the rod's (B43: fishing from a boat), so the driving module doesn't try to get out. */
const claims = new WeakMap<Simulation, () => boolean>();
export const seatFishing = (sim: Simulation): boolean => claims.get(sim)?.() ?? false;
export const setSeatFishing = (sim: Simulation, f: () => boolean): void => void claims.set(sim, f);
