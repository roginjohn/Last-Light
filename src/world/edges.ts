import { lineEnds } from '../core/roadLine';
import type { WorldMap } from './map';

/**
 * Why the map ends where it does (B64): every metre of its edge has something you can see standing
 * there. The invisible walls (`boundaryWalls`) still stop you; this says what they are.
 */
type EdgeStyle = 'roadblock' | 'trees' | 'fence' | 'quarantine' | 'buoys';

/** The four sides, clockwise from the north (z = minZ). */
export type Side = 'n' | 'e' | 's' | 'w';
export const SIDES: readonly Side[] = ['n', 'e', 's', 'w'];

/** A stretch of one side with one kind of barrier, from `from` to `to` metres along it (west→east, north→south). */
export interface EdgeRun {
  side: Side;
  style: EdgeStyle;
  from: number;
  to: number;
}

/** A road leaving the map: where it crosses the edge and how wide it is. */
export interface RoadExit {
  side: Side;
  x: number;
  z: number;
  width: number;
}

/** The sea, or water deeper than this, at the edge gets a line of buoys rather than a fence. */
const DEEP = 0.8;
/** Metres of roadblock either side of a road's edge. */
const SHOULDER = 1.5;
/** Barrier runs shorter than this are merged into their neighbour. */
const MIN_RUN = 4;

/** The roads that run off the map's edge. */
export function roadExits(map: WorldMap): RoadExit[] {
  const { minX, minZ, maxX, maxZ } = map.bounds;
  const out: RoadExit[] = [];
  map.def.roads.forEach((r, i) => {
    for (const [e] of lineEnds(map.lines[i] ?? [])) {
      const side: Side | null =
        Math.abs(e.z - minZ) < 0.01
          ? 'n'
          : Math.abs(e.x - maxX) < 0.01
            ? 'e'
            : Math.abs(e.z - maxZ) < 0.01
              ? 's'
              : Math.abs(e.x - minX) < 0.01
                ? 'w'
                : null;
      if (side) out.push({ side, x: e.x, z: e.z, width: r.width });
    }
  });
  return out;
}

/** A side's length, and the point `d` metres along it, `inset` metres inside the map. */
export function sidePoint(map: WorldMap, side: Side, d: number, inset = 0): { x: number; z: number } {
  const { minX, minZ, maxX, maxZ } = map.bounds;
  switch (side) {
    case 'n':
      return { x: minX + d, z: minZ + inset };
    case 's':
      return { x: minX + d, z: maxZ - inset };
    case 'w':
      return { x: minX + inset, z: minZ + d };
    case 'e':
      return { x: maxX - inset, z: minZ + d };
  }
}

export function sideLength(map: WorldMap, side: Side): number {
  const { minX, minZ, maxX, maxZ } = map.bounds;
  return side === 'n' || side === 's' ? maxX - minX : maxZ - minZ;
}

/** The barrier at one point of an edge, from the roads, the water and the tile's kit. */
function styleAt(map: WorldMap, side: Side, d: number, exits: readonly RoadExit[]): EdgeStyle {
  const p = sidePoint(map, side, d, 1);
  for (const e of exits) {
    if (e.side !== side) continue;
    const at = side === 'n' || side === 's' ? e.x - map.bounds.minX : e.z - map.bounds.minZ;
    if (Math.abs(d - at) <= e.width / 2 + SHOULDER) return 'roadblock';
  }
  if (map.depthAt(p.x, p.z) > DEEP || map.water.bodyAt(p.x, p.z)?.kind === 'sea') return 'buoys';
  const tile = map.tileAt(p.x, p.z);
  if (!tile) return 'trees';
  const kit = map.kitOf(tile);
  return kit.edge ?? (kit.ground === 'paved' ? 'quarantine' : 'trees');
}

/**
 * The barriers along the whole edge (B64), as runs that cover every side end to end. Sampled every
 * metre; a run shorter than a few metres (a sliver of water, a tile corner) joins the one before it,
 * except a roadblock, which always spans its road.
 */
export function edgePlan(map: WorldMap): EdgeRun[] {
  const exits = roadExits(map);
  return SIDES.flatMap((side) => {
    const runs: EdgeRun[] = [];
    for (let d = 0; d < sideLength(map, side); d += 1) {
      const style = styleAt(map, side, d + 0.5, exits);
      const last = runs.at(-1);
      if (last?.style === style) last.to = d + 1;
      else runs.push({ side, style, from: d, to: d + 1 });
    }
    return joinMatching(foldSlivers(runs));
  });
}

/** Folds runs shorter than `MIN_RUN` into a neighbour (never a roadblock into something else, or the reverse). */
function foldSlivers(runs: EdgeRun[]): EdgeRun[] {
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (!r || r.style === 'roadblock' || r.to - r.from >= MIN_RUN) continue;
    const into = [runs[i - 1], runs[i + 1]].find((n) => n && n.style !== 'roadblock');
    if (!into) continue;
    into.from = Math.min(into.from, r.from);
    into.to = Math.max(into.to, r.to);
    runs.splice(i--, 1);
  }
  return runs;
}

/** Joins neighbouring runs that now have the same style. */
function joinMatching(runs: EdgeRun[]): EdgeRun[] {
  const out: EdgeRun[] = [];
  for (const r of runs) {
    const last = out.at(-1);
    if (last?.style === r.style && Math.abs(last.to - r.from) < 1e-6) last.to = r.to;
    else out.push({ ...r });
  }
  return out;
}
