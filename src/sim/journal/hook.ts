import type { Simulation } from '../simulation';

/**
 * What the journal (B53, ADR 0058) tells the startup modules once its chunk has loaded: whether a set
 * is complete (its decor can be built then), and the stashes its clues pin on the map. Before it loads, a set's decor stays locked.
 */
export interface JournalHook {
  complete(set: string): boolean;
  /** Stashes a clue has pinned on the map and not yet dug up. */
  pins(): { id: string; name: string; x: number; z: number }[];
}

const hooks = new WeakMap<Simulation, JournalHook>();

export function journalOf(sim: Simulation): JournalHook | undefined {
  return hooks.get(sim);
}

export function setJournalHook(sim: Simulation, hook: JournalHook): void {
  hooks.set(sim, hook);
}
