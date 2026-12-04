import type { Simulation } from '../simulation';

/** How many survivors live at the base (B51: base level 5 asks for two), once survivors have loaded. */
const hooks = new WeakMap<Simulation, () => number>();

export function survivorCount(sim: Simulation): number {
  return hooks.get(sim)?.() ?? 0;
}

export function setSurvivorCount(sim: Simulation, count: () => number): void {
  hooks.set(sim, count);
}
