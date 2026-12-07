/** A point on the ground plane. */
export interface Pt {
  x: number;
  z: number;
}

/** A straight road: its centre, length and width, and the axis it runs along. */
export interface StraightLine {
  x: number;
  z: number;
  len: number;
  width: number;
  axis: 'x' | 'z';
}
/** A road along a path (B64): its corners are rounded to `radius`. */
interface PathLine {
  path: readonly Pt[];
  radius: number;
  width: number;
}
type Road = StraightLine | PathLine;

/** Metres between points on a rounded corner. */
const ARC_STEP = 1.5;

/** A line's legs, as pairs of points. */
export function legs(line: readonly Pt[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  let prev: Pt | undefined;
  for (const p of line) {
    if (prev) out.push([prev, p]);
    prev = p;
  }
  return out;
}

/** A line's two ends, each with the point before it (none for a line of fewer than two points). */
export function lineEnds(line: readonly Pt[]): [end: Pt, prev: Pt][] {
  const [a, b] = line,
    [y, z] = line.slice(-2);
  return a && b && y && z
    ? [
        [a, b],
        [z, y],
      ]
    : [];
}

export const isStraight = <R extends Road>(r: R): r is Extract<R, StraightLine> => !('path' in r);

/**
 * A road's centre line (B64): its two ends for a straight road; for a road with a path, the path
 * with each corner rounded to the road's radius (less where a leg is too short), as short legs.
 */
export function centreLine(r: Road): Pt[] {
  if (isStraight(r)) {
    const h = r.len / 2;
    return r.axis === 'x'
      ? [
          { x: r.x - h, z: r.z },
          { x: r.x + h, z: r.z },
        ]
      : [
          { x: r.x, z: r.z - h },
          { x: r.x, z: r.z + h },
        ];
  }
  const p = r.path;
  const out: Pt[] = p.slice(0, 1);
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1],
      b = p[i],
      c = p[i + 1];
    if (!a || !b || !c) continue;
    const l1 = Math.hypot(b.x - a.x, b.z - a.z),
      l2 = Math.hypot(c.x - b.x, c.z - b.z);
    const [ux, uz, vx, vz] = [(b.x - a.x) / l1, (b.z - a.z) / l1, (c.x - b.x) / l2, (c.z - b.z) / l2];
    const turn = Math.acos(Math.max(-1, Math.min(1, ux * vx + uz * vz)));
    const t = Math.min(r.radius * Math.tan(turn / 2), l1 / 2, l2 / 2);
    if (turn < 1e-3 || t < 1e-3) {
      out.push(b);
      continue;
    }
    // The arc from the tangent point on the way in to the one on the way out, about its centre.
    const rad = t / Math.tan(turn / 2);
    const side = ux * vz - uz * vx > 0 ? 1 : -1;
    const s = { x: b.x - ux * t, z: b.z - uz * t };
    const o = { x: s.x - uz * side * rad, z: s.z + ux * side * rad };
    const a0 = Math.atan2(s.z - o.z, s.x - o.x);
    const n = Math.max(1, Math.ceil((turn * rad) / ARC_STEP));
    for (let k = 0; k <= n; k++) {
      const ang = a0 + (side * turn * k) / n;
      out.push({ x: o.x + Math.cos(ang) * rad, z: o.z + Math.sin(ang) * rad });
    }
  }
  out.push(...p.slice(-1));
  return out;
}

/** Distance from a point to the edge of a strip `hw` either side of the leg a→b, square at the ends (negative inside). */
export function legDistance(a: Pt, b: Pt, hw: number, x: number, z: number): number {
  const lx = b.x - a.x,
    lz = b.z - a.z;
  const len = Math.hypot(lx, lz);
  if (len < 1e-9) return Math.hypot(x - a.x, z - a.z) - hw;
  const u = ((x - a.x) * lx + (z - a.z) * lz) / len,
    v = ((x - a.x) * lz - (z - a.z) * lx) / len;
  const along = Math.abs(u - len / 2) - len / 2,
    across = Math.abs(v) - hw;
  return along > 0 ? Math.hypot(along, Math.max(across, 0)) : across;
}

/** Distance from a point to a centre line's edge (negative on the road). */
export function lineDistance(line: readonly Pt[], hw: number, x: number, z: number): number {
  let d = Infinity;
  for (const [a, b] of legs(line)) d = Math.min(d, legDistance(a, b, hw, x, z));
  return d;
}

/**
 * The legs of a centre line inside a tile's square (its edges are cut where the line crosses them),
 * as runs of points: one run per stretch of the line that passes through the square.
 */
export function clipLine(line: readonly Pt[], minX: number, minZ: number, maxX: number, maxZ: number): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] | null = null;
  for (const [a, b] of legs(line)) {
    // Liang–Barsky: the part of a→b inside the square.
    let t0 = 0,
      t1 = 1;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    for (const [p, q] of [
      [-dx, a.x - minX],
      [dx, maxX - a.x],
      [-dz, a.z - minZ],
      [dz, maxZ - a.z],
    ] as const) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) t1 = -1;
        continue;
      }
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    if (t1 - t0 < 1e-9) {
      run = null;
      continue;
    }
    const s = { x: a.x + dx * t0, z: a.z + dz * t0 },
      e = { x: a.x + dx * t1, z: a.z + dz * t1 };
    if (!run || t0 > 1e-9) runs.push((run = [s]));
    run.push(e);
    if (t1 < 1 - 1e-9) run = null;
  }
  return runs;
}
