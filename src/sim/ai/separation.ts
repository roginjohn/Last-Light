import type { AgentGrid } from '../collision/agents';
import type { Simulation } from '../simulation';

/**
 * Pushes a zombie apart from overlapping neighbours (B09), so a crowd spreads round its target
 * instead of stacking: up to `strength` m/s at full overlap, added to its velocity.
 */
export function separateFrom(grid: AgentGrid, c: Simulation['c'], strength: number, e: number): void {
  if (strength <= 0) return;
  const { Transform: T, Velocity: V, Body } = c;
  const x = T.x[e]!,
    z = T.z[e]!,
    r = Body.radius[e]!;
  for (const o of grid.query(x, z, r + 1)) {
    if (o === e) continue;
    const dx = x - T.x[o]!,
      dz = z - T.z[o]!;
    const d = Math.hypot(dx, dz),
      min = r + Body.radius[o]!;
    if (d >= min || d < 1e-6) continue;
    const push = strength * (1 - d / min);
    V.x[e] = V.x[e]! + (dx / d) * push;
    V.z[e] = V.z[e]! + (dz / d) * push;
  }
}
