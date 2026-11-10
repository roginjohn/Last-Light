import { getBase } from '../base';
import type { Simulation } from '../simulation';

/** Per-walker state for getting unstuck. */
interface Progress {
  best: number;
  stuck: number;
  sidestep: number;
  sx: number;
  sz: number;
}

/**
 * Steering for Scout (B24): straight at the goal; if the base's walls are in between (one end inside
 * the walls, the other outside), through the nearest standing gate first (Scout passes gates like
 * Rook); and a sidestep when he stops making progress (a car, a tree, a zombie).
 */
export function createSteer(sim: Simulation, eid: number) {
  const { Transform: T, Velocity: V } = sim.c;
  const p: Progress = { best: Infinity, stuck: 0, sidestep: 0, sx: 0, sz: 0 };
  let goalKey = '';

  /** The base's wall ring as a rectangle (wall and gate centres), or null with no base. */
  const ring = () => {
    const W = getBase(sim)?.walls;
    if (!W) return null;
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < W.box.length; i++) {
      if (!W.exists[i] || W.station[i]) continue;
      const b = W.box[i]!;
      [minX, minZ, maxX, maxZ] = [Math.min(minX, b.x), Math.min(minZ, b.z), Math.max(maxX, b.x), Math.max(maxZ, b.z)];
    }
    return minX <= maxX ? { minX, minZ, maxX, maxZ, W } : null;
  };
  type Ring = NonNullable<ReturnType<typeof ring>>;
  /** Inside the walls (their centre line: a body can't stand on a wall, only in a gate's opening). */
  const inside = (r: Ring, x: number, z: number) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
  /** Outside to outside with the ring in the way: round its nearest corner. */
  const around = (r: Ring, sx: number, sz: number, x: number, z: number): { x: number; z: number } | null => {
    if (sim.collision.segmentClear(sx, sz, x, z)) return null;
    const m = 2;
    let best: { x: number; z: number } | null = null,
      bestD = Infinity;
    for (const cx of [r.minX - m, r.maxX + m])
      for (const cz of [r.minZ - m, r.maxZ + m]) {
        if (Math.hypot(cx - sx, cz - sz) < 0.8 || !sim.collision.segmentClear(sx, sz, cx, cz)) continue;
        // A corner that sees the goal beats one that doesn't (that would need a second corner).
        const d = Math.hypot(cx - sx, cz - sz) + Math.hypot(x - cx, z - cz) + (sim.collision.segmentClear(cx, cz, x, z) ? 0 : 1000);
        if (d < bestD) [best, bestD] = [{ x: cx, z: cz }, d];
      }
    return best;
  };

  /** Where to head for (x, z): the goal, or a gate on the way. */
  const waypoint = (x: number, z: number): { x: number; z: number } => {
    const sx = T.x[eid]!,
      sz = T.z[eid]!;
    const r = ring();
    if (!r) return { x, z };
    const a = inside(r, sx, sz),
      b = inside(r, x, z);
    if (!a && !b) return around(r, sx, sz, x, z) ?? { x, z };
    if (a === b) return { x, z };
    let best = -1,
      bestD = Infinity;
    for (let i = 0; i < r.W.box.length; i++) {
      if (!r.W.gate[i] || !r.W.exists[i]) continue;
      const d = Math.hypot(r.W.box[i]!.x - sx, r.W.box[i]!.z - sz);
      if (d < bestD) [best, bestD] = [i, d];
    }
    if (best < 0) return { x, z };
    const g = r.W.box[best]!;
    // The gate's normal (across the wall), pointing out of the ring; `out` is +1 to leave, −1 to come in.
    let nx = Math.sin(g.rot),
      nz = Math.cos(g.rot);
    if ((g.x - (r.minX + r.maxX) / 2) * nx + (g.z - (r.minZ + r.maxZ) / 2) * nz < 0) [nx, nz] = [-nx, -nz];
    const out = a ? 1 : -1;
    // Line up 1.2 m before the gate on his side, then go straight through to 1.5 m past it.
    const before = -((sx - g.x) * nx + (sz - g.z) * nz) * out;
    const along = Math.hypot(sx - g.x + nx * before * out, sz - g.z + nz * before * out);
    if (along > 0.5 && before > 0.3) return { x: g.x - nx * 1.2 * out, z: g.z - nz * 1.2 * out };
    return { x: g.x + nx * 1.5 * out, z: g.z + nz * 1.5 * out };
  };

  return {
    /** Moves toward (x, z) at `speed`; returns the distance left to the goal itself. */
    to(x: number, z: number, speed: number, dt: number, slow = 1): number {
      const dist = Math.hypot(x - T.x[eid]!, z - T.z[eid]!);
      const w = waypoint(x, z);
      // Progress is measured toward the waypoint (a gate or corner first can take him away from the goal).
      const key = `${Math.round(w.x * 2)},${Math.round(w.z * 2)}`;
      if (key !== goalKey) [goalKey, p.best, p.stuck] = [key, Infinity, 0];
      const toW = Math.hypot(w.x - T.x[eid]!, w.z - T.z[eid]!);
      let dx = w.x - T.x[eid]!,
        dz = w.z - T.z[eid]!;
      if (p.sidestep > 0) {
        p.sidestep -= dt;
        [dx, dz] = [p.sx, p.sz];
      } else if (toW < p.best - 0.25) [p.best, p.stuck] = [toW, 0];
      else if ((p.stuck += dt) > 1.2) {
        const len = Math.max(Math.hypot(dx, dz), 1e-6);
        const side = sim.rng.next() < 0.5 ? -1 : 1;
        [p.sx, p.sz, p.sidestep, p.stuck, p.best] = [(-dz / len) * side, (dx / len) * side, 0.7, 0, toW];
      }
      const len = Math.hypot(dx, dz);
      V.x[eid] = len > 1e-6 ? (dx / len) * speed * slow : 0;
      V.z[eid] = len > 1e-6 ? (dz / len) * speed * slow : 0;
      if (len > 1e-6) T.rot[eid] = Math.atan2(dx, dz);
      return dist;
    },
    stop(): void {
      V.x[eid] = V.z[eid] = 0;
    },
  };
}
