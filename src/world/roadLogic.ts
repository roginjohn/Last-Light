import { lineEnds } from '../core/roadLine';
import type { CollisionWorld } from '../sim/collision';
import type { World } from './index';

/** A compound a road must not end in or run through: its walls' square (B64). */
export interface Lot {
  id: string;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** How near a road's end may come to a lot, metres. */
const LOT_MARGIN = 2;
/** How far past a road's end a bridge may start, metres. */
const BRIDGE_GAP = 8;

/** A base's compound: the square its starting walls stand on (each wall is a 2 m segment). */
export function lotOf(id: string, walls: readonly { x: number; z: number }[]): Lot {
  const xs = walls.map((w) => w.x),
    zs = walls.map((w) => w.z);
  return { id, minX: Math.min(...xs) - 1, minZ: Math.min(...zs) - 1, maxX: Math.max(...xs) + 1, maxZ: Math.max(...zs) + 1 };
}

/**
 * The road logic (B64): every road's end leads somewhere: the map's edge (where a roadblock says
 * why it stops), another road, a bridge, or a dead end with room to turn (open ground as wide as the
 * road all round). No road ends in or against a lot, and none runs through one.
 */
export function checkRoadLogic(
  world: World,
  collision: CollisionWorld,
  lots: readonly Lot[],
): { tile: string; check: 'ends'; message: string }[] {
  const issues: { tile: string; check: 'ends'; message: string }[] = [];
  const map = world.map;
  const { minX, minZ, maxX, maxZ } = map.bounds;
  const out = { x: 0, z: 0 };
  map.def.roads.forEach((r, i) => {
    for (const [e, p] of lineEnds(map.lines[i] ?? [])) {
      const len = Math.hypot(e.x - p.x, e.z - p.z);
      const [dx, dz] = [(e.x - p.x) / len, (e.z - p.z) / len];
      const at = `(${e.x.toFixed(1)}, ${e.z.toFixed(1)})`;
      const tile = map.tileAt(e.x - dx * 0.1, e.z - dz * 0.1)?.id ?? '?';
      const lot = lots.find(
        (l) => e.x > l.minX - LOT_MARGIN && e.x < l.maxX + LOT_MARGIN && e.z > l.minZ - LOT_MARGIN && e.z < l.maxZ + LOT_MARGIN,
      );
      if (lot) issues.push({ tile, check: 'ends', message: `the road ends at ${at}, in or against the ${lot.id} lot` });
      const edge = Math.min(Math.abs(e.x - minX), Math.abs(e.x - maxX), Math.abs(e.z - minZ), Math.abs(e.z - maxZ)) < 0.01;
      // Another road touches its end (straight on, or a side road meeting its corner).
      const junction = map.def.roads.some((_, j) => {
        if (j === i) return false;
        for (let w = -r.width / 2; w <= r.width / 2 + 1e-6; w += r.width / 8)
          if (map.roadDistanceOf(j, e.x + dx * 0.3 - dz * w, e.z + dz * 0.3 + dx * w) <= 0.31) return true;
        return false;
      });
      let bridge = false;
      for (let s = 0; s <= BRIDGE_GAP && !bridge; s += 0.5) bridge = map.water.pierAt(e.x + dx * s, e.z + dz * s) !== null;
      const turn = !collision.resolve(e.x, e.z, r.width, out) && map.depthAt(e.x, e.z) <= 0;
      if (!edge && !junction && !bridge && !turn)
        issues.push({ tile, check: 'ends', message: `the road ends at ${at} with nowhere to go and no room to turn` });
    }
  });
  // No road runs through a lot.
  for (const l of lots) {
    const hit = crossing(l, (x, z) => map.roadDistance(x, z) < 0);
    if (hit)
      issues.push({
        tile: map.tileAt(hit.x, hit.z)?.id ?? '?',
        check: 'ends',
        message: `a road runs through the ${l.id} lot at (${hit.x}, ${hit.z})`,
      });
  }
  return issues;
}

/** The first point of a half-metre grid over a lot where `onRoad` holds. */
function crossing(l: Lot, onRoad: (x: number, z: number) => boolean): { x: number; z: number } | null {
  for (let x = l.minX + 0.25; x < l.maxX; x += 0.5) for (let z = l.minZ + 0.25; z < l.maxZ; z += 0.5) if (onRoad(x, z)) return { x, z };
  return null;
}
