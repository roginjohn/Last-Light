import type { Simulation } from '../simulation';

/** A roaming horde as the map shows it once spotted (B45). */
interface HordeDot {
  id: number;
  x: number;
  z: number;
  size: number;
}

/** What startup code (the map) may ask the roster, which loads after startup (B45). */
export interface RosterHook {
  /** Hordes Rook has spotted that are still out there. */
  spottedHordes(): readonly HordeDot[];
}

const hooks = new WeakMap<Simulation, RosterHook>();

/** The roster's hook once its chunk has loaded, else undefined. */
export function rosterOf(sim: Simulation): RosterHook | undefined {
  return hooks.get(sim);
}

export function setRosterHook(sim: Simulation, hook: RosterHook): void {
  hooks.set(sim, hook);
}
