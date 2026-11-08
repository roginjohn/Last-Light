import type { Combat } from '../sim/combat';
import type { Simulation } from '../sim/simulation';

/** Aim assist cone (MOBILE_PLAN §4.3): targets within this half-angle of where Rook faces. */
const HALF_CONE = (70 * Math.PI) / 180;

/**
 * Aim assist for touch (M1): the direction to the nearest living target in a 140° cone in front of
 * `eid`, within `reach` metres, or null if there is none (the swing then goes where Rook faces).
 * Read-only over the combat module's agent grid: no sim state changes, so it stays deterministic.
 */
export function aimAssist(sim: Simulation, combat: Combat, eid: number, reach: number): { x: number; z: number } | null {
  const T = sim.c.Transform;
  const x = T.x[eid] ?? 0,
    z = T.z[eid] ?? 0,
    rot = T.rot[eid] ?? 0;
  const fx = Math.sin(rot),
    fz = Math.cos(rot),
    cos = Math.cos(HALF_CONE);
  let best: { x: number; z: number } | null = null,
    bestD = Infinity;
  for (const o of combat.grid.query(x, z, reach)) {
    if (o === eid || combat.isDead(o) || !combat.Health.max[o]) continue;
    const dx = (T.x[o] ?? 0) - x,
      dz = (T.z[o] ?? 0) - z,
      d = Math.hypot(dx, dz);
    if (d > reach || d < 1e-6 || (dx * fx + dz * fz) / d < cos) continue;
    if (d < bestD) {
      bestD = d;
      best = { x: dx / d, z: dz / d };
    }
  }
  return best;
}
