import type { Simulation } from '../simulation';
import type { Garage } from './index';

const garages = new WeakMap<Simulation, Garage>();

/**
 * The garage of a simulation, once registered (B37: the garage sim loads after startup, so features
 * that only look it up find it here without pulling it into the startup bundle).
 */
export function getGarage(sim: Simulation): Garage | undefined {
  return garages.get(sim);
}
export function setGarage(sim: Simulation, g: Garage): void {
  garages.set(sim, g);
}
