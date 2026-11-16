import type { Content } from '../../content';

type Rules = Content['balance']['farming'];
export type Crop = Rules['crops'][number];

/** A garden bed's state (B28): its crop (or none), how many plants, growth 0..1 and water 0..1. */
export interface Bed {
  crop: string | null;
  plants: number;
  grown: number;
  water: number;
}

/** 0 sprout, 1 young, 2 grown, 3 ready (GAME_PLAN §11: four visible stages). */
export function stageOf(grown: number): number {
  return grown >= 1 ? 3 : Math.min(2, Math.floor(grown * 3));
}

/**
 * One step of a bed (pure). A planted crop grows `dt / (days × cycle)` while the bed has water; the
 * water drains a bar per `1 / drain` days, faster for thirsty crops (`high`) and in heat (`heat`, the
 * day's weather ×). An empty bed dries at the medium rate. A ready crop waits; nothing rots.
 */
export function growStep(b: Bed, crop: Crop | undefined, rules: Rules, o: { dt: number; cycle: number; heat: number }): void {
  if (crop && b.water > 0 && b.grown < 1) b.grown = Math.min(1, b.grown + o.dt / (crop.days * o.cycle));
  const demand = rules.water[crop?.water ?? 'medium'];
  b.water = Math.max(0, b.water - (o.dt / o.cycle) * rules.water.drain * demand * o.heat);
}
