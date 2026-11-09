import type { Stat } from '../../content/schemas';
import type { Simulation } from '../simulation';

declare module '../../core/events' {
  interface GameEventMap {
    /** The modifiers changed (a perk was taken): modules that cache a stat (the backpack's size) refresh. */
    'progress/modifiers': Record<string, never>;
  }
}

/** One source's changes to the stats (a perk; later gear, blueprints, survivors). */
export interface Modifier {
  stat: Stat;
  op: 'add' | 'mul';
  value: number;
}

/**
 * The stat modifiers in force (B20, ADR 0023). For each stat, `add` values are summed onto the base
 * and then `mul` values multiply it: `(base + Σadd) × Πmul`. Order of sources never matters.
 */
export class Modifiers {
  private readonly add = new Map<Stat, number>();
  private readonly mul = new Map<Stat, number>();
  private readonly sources = new Map<string, readonly Modifier[]>();
  /** Bumps on every change (modules that derive values from the stats rebuild them then). */
  version = 0;

  /** Sets (or replaces) one source's modifiers, e.g. a perk's. */
  set(source: string, list: readonly Modifier[]): void {
    this.sources.set(source, list);
    this.rebuild();
  }

  remove(source: string): void {
    if (this.sources.delete(source)) this.rebuild();
  }

  /** A stat's value for a base: `(base + Σadd) × Πmul`. */
  apply(stat: Stat, base: number): number {
    return (base + (this.add.get(stat) ?? 0)) * (this.mul.get(stat) ?? 1);
  }

  /** The multiplier alone (Πmul), for stats that are pure factors. */
  factor(stat: Stat): number {
    return this.mul.get(stat) ?? 1;
  }

  /** The sum alone (Σadd), for stats that are pure additions. */
  bonus(stat: Stat): number {
    return this.add.get(stat) ?? 0;
  }

  private rebuild(): void {
    this.version++;
    this.add.clear();
    this.mul.clear();
    for (const list of this.sources.values())
      for (const m of list) {
        if (m.op === 'add') this.add.set(m.stat, (this.add.get(m.stat) ?? 0) + m.value);
        else this.mul.set(m.stat, (this.mul.get(m.stat) ?? 1) * m.value);
      }
  }
}

const all = new WeakMap<Simulation, Modifiers>();

/** The simulation's modifiers (none until perks are taken); any module can read them. */
export function modifiersOf(sim: Simulation): Modifiers {
  let m = all.get(sim);
  if (!m) all.set(sim, (m = new Modifiers()));
  return m;
}
