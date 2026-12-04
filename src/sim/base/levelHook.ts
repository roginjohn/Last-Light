import type { Simulation } from '../simulation';

/**
 * What the base level (B51, ADR 0056) tells the startup modules, once its chunk has loaded: the build
 * area and wall cap, a piece's limit, the safehouse's beds and radio channels, and the survivors'
 * morale. Before it loads (or in a sandbox without it) building keeps its old rules.
 */
export interface LevelHook {
  level(): number;
  /** Building is allowed within this distance of home. */
  radius(): number;
  /** Most wall and gate segments near home. */
  walls(): number;
  /** Most of this piece at home, or undefined when it has no limit. */
  limit(structure: string): number | undefined;
  /** Beds for survivors: bunks, bunkhouses and the safehouse's own. */
  beds(standing: (structure: string) => number): number;
  /** Radio channels the safehouse adds (the roof mast). */
  channels(): number;
  /** Decor: the survivors' work share added, and whether they're cheered up. */
  morale(): { bonus: number; happy: boolean };
  /** Extra dawns an injured survivor mends each dawn (the med station). */
  mend(): number;
  /** The guard's reach × this (a watchtower). */
  guardReach(): number;
}

const hooks = new WeakMap<Simulation, LevelHook>();

export function levelOf(sim: Simulation): LevelHook | undefined {
  return hooks.get(sim);
}

export function setLevelHook(sim: Simulation, hook: LevelHook): void {
  hooks.set(sim, hook);
}
