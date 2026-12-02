import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import type { BaseHandle } from '../base';
import { powerOf } from '../power/handle';
import { getScout } from '../scout';
import type { SimContext, Simulation } from '../simulation';
import { stageOf, type Bed, type Crop, type Plot } from './grow';

type Rules = Content['balance']['farming'];

declare module '../../core/events' {
  interface GameEventMap {
    /** A storm flattened tall crops in the open (B42): they lost a stage. */
    'farming/flattened': { bed: number; crop: string };
    /** Crows got into an open field (B42): plants lost. */
    'farming/crows': { bed: number; lost: number };
  }
}

interface Ctx {
  sim: Simulation;
  rules: Rules;
  base: BaseHandle;
  crops: ReadonlyMap<string, Crop>;
  plotOf(i: number): Plot | undefined;
  bedOf(i: number): Bed;
  bump(): void;
}

/**
 * The farm out in the weather (B42, GAME_PLAN §11): storms flatten tall crops in the open, crows
 * come for open fields once a day unless a scarecrow or Scout is near, and powered sprinklers keep
 * the plots around them watered.
 */
export function outdoors(c: Ctx) {
  const W = c.base.walls;
  const T = c.sim.c.Transform;
  const near = (i: number, structure: string, r: number) => {
    const b = W.box[i]!;
    for (let j = 0; j < W.box.length; j++)
      if (W.exists[j] && W.active[j] && W.structure[j] === structure && Math.hypot(W.box[j]!.x - b.x, W.box[j]!.z - b.z) <= r) return true;
    return false;
  };
  let flattenedOn = -1;

  /** A storm day: every tall crop in the open loses a stage, once that day. */
  const storm = (ctx: SimContext, plots: readonly number[], day: number) => {
    if (flattenedOn === day) return;
    flattenedOn = day;
    for (const i of plots) {
      const b = c.bedOf(i);
      const crop = b.crop ? c.crops.get(b.crop) : undefined;
      if (!crop?.tall || c.plotOf(i)?.cover || stageOf(b.grown) === 0) continue;
      b.grown = Math.max(0, Math.min(b.grown, 1) - 1 / 3);
      c.bump();
      ctx.events.emit('farming/flattened', { bed: i, crop: crop.id });
    }
  };

  /** Each morning, crows try every planted open field: a scarecrow or Scout nearby keeps them off. */
  const crows = (plots: readonly number[], day: number) => {
    const scout = getScout(c.sim);
    const dog = scout && scout.found() && scout.eid() >= 0 ? scout.eid() : -1;
    for (const i of plots) {
      const b = c.bedOf(i);
      if (!b.crop || !c.plotOf(i)?.open || b.plants <= 1) continue;
      if (new Rng(`${c.sim.seed}|crows|${day}|${i}`).next() >= c.rules.crows.chance) continue;
      if (near(i, c.rules.crows.scarecrow, c.rules.crows.scare)) continue;
      const box = W.box[i]!;
      if (dog >= 0 && Math.hypot((T.x[dog] ?? 0) - box.x, (T.z[dog] ?? 0) - box.z) <= c.rules.crows.scare) continue;
      const lost = Math.min(c.rules.crows.take, b.plants - 1);
      b.plants -= lost;
      c.bump();
      c.sim.events.emit('farming/crows', { bed: i, lost });
    }
  };

  /** Plots within reach of a running (powered) sprinkler stay full. */
  const sprinklers = (plots: readonly number[]) => {
    const power = powerOf(c.sim);
    if (!power) return;
    const on: number[] = [];
    for (let j = 0; j < W.box.length; j++) if (W.exists[j] && W.structure[j] === c.rules.sprinkler.structure && power.lit(j)) on.push(j);
    if (!on.length) return;
    for (const i of plots) {
      const b = W.box[i]!;
      if (on.some((j) => Math.hypot(W.box[j]!.x - b.x, W.box[j]!.z - b.z) <= c.rules.sprinkler.radius)) c.bedOf(i).water = 1;
    }
  };

  return { storm, crows, sprinklers, guarded: (i: number) => near(i, c.rules.crows.scarecrow, c.rules.crows.scare) };
}
