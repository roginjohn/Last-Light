import type { Content } from '../../content';

type Rules = Content['balance']['farming'];
export type Crop = Rules['crops'][number];
export type Plot = Rules['plots'][number];

/** A plot's state (B28; fields and greenhouses B42): its crop (or none), plants, growth 0..1, water 0..1, soil ★. */
export interface Bed {
  crop: string | null;
  plants: number;
  grown: number;
  water: number;
  /** Soil quality, 1 to `soil.max` stars (compost raises it, B42). */
  soil: number;
}

/** 0 sprout, 1 young, 2 grown, 3 ready (GAME_PLAN §11: four visible stages). */
export function stageOf(grown: number): number {
  return grown >= 1 ? 3 : Math.min(2, Math.floor(grown * 3));
}

/**
 * One step of a plot (pure). A planted crop grows `dt / (days × cycle)` while the plot has water; the
 * water drains a bar per `1 / drain` days, faster for thirsty crops (`high`) and in heat (`heat`, the
 * day's weather ×; a greenhouse keeps the heat out). An empty plot dries at the medium rate. A ready
 * crop waits; nothing rots.
 */
export function growStep(
  b: Bed,
  crop: Crop | undefined,
  rules: Rules,
  o: { dt: number; cycle: number; heat: number; cover?: boolean },
): void {
  if (crop && b.water > 0 && b.grown < 1) b.grown = Math.min(1, b.grown + o.dt / (crop.days * o.cycle));
  const demand = rules.water[crop?.water ?? 'medium'];
  const heat = o.cover ? 1 : o.heat;
  b.water = Math.max(0, b.water - (o.dt / o.cycle) * rules.water.drain * demand * heat);
}

/** What a harvest gives (B42): the crop's yield per plant, +`bonus` a soil star above the first. */
export function harvestOf(crop: Crop, plants: number, soil: number, rules: Rules): { items: number; seeds: number } {
  return {
    items: Math.round(crop.yield * plants * (1 + rules.soil.bonus * (Math.max(1, soil) - 1))),
    seeds: Math.round(crop.seedsBack * plants),
  };
}
