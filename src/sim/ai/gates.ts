import { getBase } from '../base';
import type { SimContext, Simulation } from '../simulation';

/**
 * Which gate each Brute goes for (B23, GAME_PLAN §6): the nearest standing gate when it first
 * looks, kept until that gate falls; after that the Brute hunts like the rest (−1).
 */
export function createGatePicker(sim: Simulation): { pick(ctx: SimContext, e: number): number; forget(e: number): void } {
  const chosen = new Map<number, number>();
  const event = { eid: 0, wall: 0 };
  const { Transform: T } = sim.c;

  const nearest = (e: number): number => {
    const W = getBase(sim)?.walls;
    if (!W) return -1;
    let best = -1,
      bestD = Infinity;
    for (let i = 0; i < W.box.length; i++) {
      if (!W.gate[i] || !W.exists[i] || !W.active[i]) continue;
      const d = Math.hypot(W.box[i]!.x - T.x[e]!, W.box[i]!.z - T.z[e]!);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };

  return {
    pick(ctx, e) {
      const W = getBase(sim)?.walls;
      if (!W) return -1;
      let g = chosen.get(e);
      if (g === undefined) {
        chosen.set(e, (g = nearest(e)));
        if (g >= 0) {
          event.eid = e;
          event.wall = g;
          ctx.events.emit('ai/gateTarget', event);
        }
      }
      return g >= 0 && W.exists[g] && W.active[g] ? g : -1;
    },
    forget: (e) => chosen.delete(e),
  };
}
