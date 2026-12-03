import type { Simulation } from '../simulation';

/** An outage the radio reports (B46): a storm brought a line down, or Brutes wrecked a substation. */
export interface GridOutage {
  cause: 'storm' | 'brute';
  /** The line's or the substation's name. */
  name: string;
}

/** The grid as the map draws it (B46): substations, lines through their faults, lit zones, lit lamps. */
interface GridMap {
  substations: { x: number; z: number; up: boolean }[];
  lines: { points: { x: number; z: number }[]; up: boolean; live: boolean }[];
  zones: { area: readonly [number, number, number, number]; lit: boolean }[];
  lamps: { x: number; z: number }[];
}

/** What startup modules ask of the grid (B46). It loads after startup with its feature. */
export interface GridHook {
  /** Watts the grid gives a base power network standing at (x, z): home's zone lit, else 0. */
  feedAt(x: number, z: number): number;
  /** Day roamers in the tile at (x, z) × this: lit zones draw zombies. */
  drawAt(x: number, z: number): number;
  /** The outage heard on the radio the morning of `day` (it happens then), or null. */
  outage(day: number): GridOutage | null;
  map(): GridMap;
  /** Bumps when the map's grid changes. */
  version(): number;
}

const hooks = new WeakMap<Simulation, GridHook>();
export const gridOf = (sim: Simulation): GridHook | undefined => hooks.get(sim);
export const setGridHook = (sim: Simulation, h: GridHook): void => void hooks.set(sim, h);
