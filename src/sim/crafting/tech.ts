import type { Content } from '../../content';
import type { Simulation } from '../simulation';

const known = new WeakMap<Simulation, Set<string>>();

/**
 * The tech nodes learned in this game (B18, GAME_PLAN §10), starting with `crafting.known`. Kept per
 * simulation so building can ask about a station's tech before (or without) the crafting module.
 */
export function techOf(sim: Simulation, content: Content): Set<string> {
  let set = known.get(sim);
  if (!set) {
    set = new Set(content.balance.crafting.known);
    known.set(sim, set);
  }
  return set;
}

export function knowsTech(sim: Simulation, content: Content, id: string): boolean {
  return techOf(sim, content).has(id);
}

const blueprints = new WeakMap<Simulation, Set<string>>();

/** Recipes learned from blueprints in this game (B20): picked up from loot and zombie drops. */
export function blueprintsOf(sim: Simulation): Set<string> {
  let set = blueprints.get(sim);
  if (!set) blueprints.set(sim, (set = new Set()));
  return set;
}
