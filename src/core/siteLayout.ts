/**
 * A signature site's floor plan (B48, GAME_PLAN §4.2): rooms as rectangles and doors as gaps in
 * the walls between them, in the building's own metres from its north-west corner (x east, z
 * south). The map stores it on the site's prop as flat number lists (`rooms`: x0, z0, x1, z1 per
 * room; `doors`: x, z, axis, width per door), so the tile builder (walls and colliders), the
 * simulation (locks, rooms) and the content checks (the lock-and-key route) read one plan.
 */

interface Room {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** A gap in a wall. `axis` 0: the wall runs along x (it stands at z); 1: it runs along z (at x). */
interface Door {
  x: number;
  z: number;
  axis: 0 | 1;
  w: number;
  /** The rooms either side: −1 is outside. */
  a: number;
  b: number;
}

export interface Plan {
  w: number;
  d: number;
  rooms: Room[];
  doors: Door[];
}

/** A straight run of wall: along x at `at` (axis 0) or along z (axis 1), from `from` to `to`. */
export interface WallRun {
  axis: 0 | 1;
  at: number;
  from: number;
  to: number;
}

const EPS = 0.01;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

/** The rooms a door at (x, z) opens between: rooms whose wall holds the whole gap. */
function sides(rooms: readonly Room[], x: number, z: number, axis: 0 | 1, w: number): number[] {
  const out: number[] = [];
  rooms.forEach((r, i) => {
    const onWall = axis === 0 ? near(r.z0, z) || near(r.z1, z) : near(r.x0, x) || near(r.x1, x);
    const along = axis === 0 ? r.x0 <= x - w / 2 + EPS && x + w / 2 <= r.x1 + EPS : r.z0 <= z - w / 2 + EPS && z + w / 2 <= r.z1 + EPS;
    if (onWall && along) out.push(i);
  });
  return out;
}

/** Reads a plan from a site prop's options; `null` if they don't describe one. */
export function planOf(o: Readonly<Record<string, unknown>>): Plan | null {
  const w = o.w,
    d = o.d,
    rs = o.rooms,
    ds = o.doors;
  if (typeof w !== 'number' || typeof d !== 'number' || !Array.isArray(rs) || !Array.isArray(ds)) return null;
  if (rs.length % 4 || ds.length % 4 || !rs.every((n) => typeof n === 'number') || !ds.every((n) => typeof n === 'number')) return null;
  const nums = (a: unknown[]) => a as number[];
  const rooms: Room[] = [];
  for (let i = 0; i < rs.length; i += 4) {
    const [x0, z0, x1, z1] = nums(rs).slice(i, i + 4) as [number, number, number, number];
    rooms.push({ x0, z0, x1, z1 });
  }
  const doors: Door[] = [];
  for (let i = 0; i < ds.length; i += 4) {
    const [x, z, ax, dw] = nums(ds).slice(i, i + 4) as [number, number, number, number];
    const axis = ax === 0 ? 0 : 1;
    const s = sides(rooms, x, z, axis, dw);
    const outer = axis === 0 ? near(z, 0) || near(z, d) : near(x, 0) || near(x, w);
    doors.push({ x, z, axis, w: dw, a: s[0] ?? -1, b: s[1] ?? (outer ? -1 : -2) });
  }
  return { w, d, rooms, doors };
}

/** What's wrong with a plan: overlapping rooms, rooms outside the footprint, doors that don't join two sides. */
export function planIssues(p: Plan): string[] {
  const out: string[] = [];
  p.rooms.forEach((r, i) => {
    if (r.x1 - r.x0 < 2 || r.z1 - r.z0 < 2) out.push(`room ${i} is smaller than 2 × 2 m`);
    if (r.x0 < -EPS || r.z0 < -EPS || r.x1 > p.w + EPS || r.z1 > p.d + EPS)
      out.push(`room ${i} is outside the ${p.w} × ${p.d} m footprint`);
    p.rooms.forEach((o, j) => {
      if (j > i && r.x0 < o.x1 - EPS && o.x0 < r.x1 - EPS && r.z0 < o.z1 - EPS && o.z0 < r.z1 - EPS)
        out.push(`rooms ${i} and ${j} overlap`);
    });
  });
  p.doors.forEach((dr, i) => {
    if (dr.w < 1.2) out.push(`door ${i} is narrower than 1.2 m`);
    if (dr.a < 0 || dr.b === -2) out.push(`door ${i} doesn't join two rooms, or a room and the outside`);
  });
  return out;
}

/** The room (index) holding the local point, or −1. */
export function roomAt(p: Plan, x: number, z: number): number {
  return p.rooms.findIndex((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
}

/** Merges [from, to] intervals that touch or overlap. */
function union(list: [number, number][]): [number, number][] {
  const s = [...list].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Cuts [from, to] gaps out of intervals. */
function cut(list: [number, number][], gaps: [number, number][]): [number, number][] {
  let cur = list;
  for (const [g0, g1] of gaps) {
    const next: [number, number][] = [];
    for (const [a, b] of cur) {
      if (g1 <= a + EPS || g0 >= b - EPS) next.push([a, b]);
      else {
        if (g0 > a + EPS) next.push([a, g0]);
        if (g1 < b - EPS) next.push([g1, b]);
      }
    }
    cur = next;
  }
  return cur;
}

/** Every wall of the plan as straight runs: each room's sides, shared sides once, door gaps cut out. */
export function wallRuns(p: Plan): WallRun[] {
  const lines = new Map<string, { axis: 0 | 1; at: number; spans: [number, number][]; gaps: [number, number][] }>();
  const line = (axis: 0 | 1, at: number) => {
    const key = `${axis}|${at.toFixed(2)}`;
    let l = lines.get(key);
    if (!l) lines.set(key, (l = { axis, at, spans: [], gaps: [] }));
    return l;
  };
  for (const r of p.rooms) {
    line(0, r.z0).spans.push([r.x0, r.x1]);
    line(0, r.z1).spans.push([r.x0, r.x1]);
    line(1, r.x0).spans.push([r.z0, r.z1]);
    line(1, r.x1).spans.push([r.z0, r.z1]);
  }
  for (const dr of p.doors) {
    const mid = dr.axis === 0 ? dr.x : dr.z;
    line(dr.axis, dr.axis === 0 ? dr.z : dr.x).gaps.push([mid - dr.w / 2, mid + dr.w / 2]);
  }
  const out: WallRun[] = [];
  for (const l of lines.values()) for (const [from, to] of cut(union(l.spans), l.gaps)) out.push({ axis: l.axis, at: l.at, from, to });
  return out;
}

/** Local plan metres → world, for a building centred on (x, z) and turned by `rot` (the props' yaw convention). */
export function planToWorld(p: Plan, at: { x: number; z: number; rot: number }, lx: number, lz: number): { x: number; z: number } {
  const dx = lx - p.w / 2,
    dz = lz - p.d / 2;
  const c = Math.cos(at.rot),
    s = Math.sin(at.rot);
  return { x: at.x + dx * c + dz * s, z: at.z - dx * s + dz * c };
}

/** World → local plan metres (the inverse of `planToWorld`). */
export function worldToPlan(p: Plan, at: { x: number; z: number; rot: number }, x: number, z: number): { x: number; z: number } {
  const dx = x - at.x,
    dz = z - at.z;
  const c = Math.cos(at.rot),
    s = Math.sin(at.rot);
  return { x: dx * c - dz * s + p.w / 2, z: dx * s + dz * c + p.d / 2 };
}
