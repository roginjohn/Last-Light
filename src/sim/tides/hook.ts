import type { Simulation } from '../simulation';

/** The radio's tide forecast (B47): the tide most likely to reach home, where it is and how soon. */
export interface TideForecast {
  size: number;
  /** Compass direction from home: 'north', 'north-east', … */
  dir: string;
  /** Metres from home. */
  dist: number;
  /** Days until it reaches home on its present path, or null if it's heading elsewhere. */
  days: number | null;
}

/** The tides as the map draws them (B47): spotted tides with where they're heading, lures, blown bridges. */
interface TidesMap {
  tides: {
    x: number;
    z: number;
    size: number;
    /** What it's walking toward: a lure (steered), a lit zone at night, home, or across the map. */
    goal: 'lure' | 'glow' | 'home' | 'wander';
    /** The rest of its path (graph nodes), from where it stands. */
    path: { x: number; z: number }[];
  }[];
  lures: { x: number; z: number; kind: string }[];
  /** Bridges: a cross where one is blown. */
  bridges: { x: number; z: number; blown: boolean }[];
}

/** What startup modules ask of the tides (B47). They load after startup with their feature. */
export interface TidesHook {
  /** Day roamers in the tile at (x, z) × this: a tide passing through sweeps them along. */
  sweptAt(x: number, z: number): number;
  /** The morning of `day`'s forecast (heard on the radio; it also marks that tide on the map), or null. */
  forecast(day: number): TideForecast | null;
  map(): TidesMap;
  /** Bumps when the map's tides change. */
  version(): number;
}

const hooks = new WeakMap<Simulation, TidesHook>();
export const tidesOf = (sim: Simulation): TidesHook | undefined => hooks.get(sim);
export const setTidesHook = (sim: Simulation, h: TidesHook): void => void hooks.set(sim, h);
