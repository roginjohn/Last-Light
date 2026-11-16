import type { Balance } from '../../content';
import type { SimContext } from '../simulation';
import type { Blackboard } from './blackboard';

/**
 * Stuck handling (B09): a zombie making no progress toward its goal for `stuckTime` sidesteps for
 * `unstickTime` (left or right of the way it was going, at random), then tries again. Returns true
 * when it just got stuck.
 */
export function trackStuck(bb: Blackboard, ai: Balance['ai'], ctx: SimContext, e: number, dx: number, dz: number, dist: number): boolean {
  if (dist < bb.bestDist[e]! - 0.3) {
    bb.bestDist[e] = dist;
    bb.stuckT[e] = 0;
    return false;
  }
  bb.stuckT[e] = bb.stuckT[e]! + ctx.dt;
  if (bb.stuckT[e]! <= ai.stuckTime) return false;
  bb.stuckT[e] = 0;
  bb.bestDist[e] = dist;
  bb.unstickT[e] = ai.unstickTime;
  const s = ctx.rng.next() < 0.5 ? -1 : 1;
  bb.ux[e] = (-dz / Math.max(dist, 1e-6)) * s;
  bb.uz[e] = (dx / Math.max(dist, 1e-6)) * s;
  return true;
}
