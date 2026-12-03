import type { Simulation } from '../simulation';

/** What other modules ask of the power grid (B42: a sprinkler runs while it's lit like a light). */
export interface PowerHandle {
  /** Whether this piece is powered now (a light, or any load such as a sprinkler). */
  lit(wall: number): boolean;
  /** Whether this generator is running now (B44: on a hot day one may spark a fire). */
  running(wall: number): boolean;
}

const handles = new WeakMap<Simulation, PowerHandle>();
export const powerOf = (sim: Simulation): PowerHandle | undefined => handles.get(sim);
export const setPowerHandle = (sim: Simulation, h: PowerHandle): void => void handles.set(sim, h);
