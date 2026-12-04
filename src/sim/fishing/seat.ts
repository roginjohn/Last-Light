import type { SimContext, Simulation } from '../simulation';

/** Whether E from a boat's seat is the rod's (B43: fishing from a boat), so the driving module doesn't try to get out. */
const claims = new WeakMap<Simulation, () => boolean>();
export const seatFishing = (sim: Simulation): boolean => claims.get(sim)?.() ?? false;
export const setSeatFishing = (sim: Simulation, f: () => boolean): void => void claims.set(sim, f);

/** A net hauled from a boat (B49: the trawler's winch): `n` fish of the water at (x, z), logged; the caller stows the items. */
type NetHaul = (ctx: SimContext, n: number, x: number, z: number) => { item: string; count: number }[];
const hauls = new WeakMap<Simulation, NetHaul>();
export const netHaul = (sim: Simulation): NetHaul | null => hauls.get(sim) ?? null;
export const setNetHaul = (sim: Simulation, f: NetHaul): void => void hauls.set(sim, f);
