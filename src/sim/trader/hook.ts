import type { Simulation } from '../simulation';

/** What the radio asks of the trader (B41). The trader loads after startup. */
export interface TraderHook {
  /** Where Mack is on `day` (today: true), or will be the day after (today: false), or null. */
  announce(day: number): { site: string; today: boolean } | null;
}

const hooks = new WeakMap<Simulation, TraderHook>();
export const traderOf = (sim: Simulation): TraderHook | undefined => hooks.get(sim);
export const setTrader = (sim: Simulation, h: TraderHook): void => void hooks.set(sim, h);
