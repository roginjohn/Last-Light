import type { Simulation } from '../simulation';

/** The raised ranged weapon as the HUD shows it (B50). */
interface RangedView {
  weapon: string;
  ammo: string;
  count: number;
  durability: number;
}

/** What startup code (the HUD's weapon chip) may ask the arsenal, which loads after startup (B50). */
export interface ArsenalHook {
  /** The ranged weapon in Rook's hands and its ammo, or null while the melee weapon is. */
  ranged(): RangedView | null;
}

const hooks = new WeakMap<Simulation, ArsenalHook>();

/** The arsenal's hook once its chunk has loaded, else undefined. */
export function arsenalOf(sim: Simulation): ArsenalHook | undefined {
  return hooks.get(sim);
}

export function setArsenalHook(sim: Simulation, hook: ArsenalHook): void {
  hooks.set(sim, hook);
}
