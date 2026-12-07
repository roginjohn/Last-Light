import { legs } from '../core/roadLine';
import type { Balance } from '../content';
import { CollisionWorld, type BoxCollider } from '../sim/collision';
import type { Tile } from './map';
import { checkRoadLogic, type Lot } from './roadLogic';
import type { World } from './index';

type Checks = Balance['world']['checks'];

export interface WorldIssue {
  tile: string;
  check: 'overhang' | 'road' | 'home' | 'crossing' | 'reach' | 'ends';
  message: string;
}

/** Places play needs to reach: Rook's home, every site and every spawn point. */
export interface WorldPoints {
  home: { x: number; z: number };
  targets: readonly { x: number; z: number; r: number; label: string }[];
  /** Compounds roads must stay out of (B64; see `checkRoadLogic`). */
  lots?: readonly Lot[];
}

/**
 * The world checks (B22, BUILD_PLAN §5.5), on built footprints: `boxes(tile)` gives each of the
 * tile's props' colliders, in `propsOf` order.
 * - **overhang:** a prop's footprint stays within `overhang` metres of its tile;
 * - **road:** every metre of every road keeps a free lane at least `roadLane` wide;
 * - **home:** Rook's home is in the home tile and on open ground;
 * - **crossing:** from home a walker reaches every tile, across every shared tile edge;
 * - **reach:** a walker gets within `reach` of every site and spawn point;
 * - **ends:** every road leads somewhere and stays out of the lots (B64, `checkRoadLogic`).
 */
export function validateWorld(
  world: World,
  boxes: (t: Tile) => readonly (readonly BoxCollider[])[],
  points: WorldPoints,
  checks: Checks,
): WorldIssue[] {
  const issues: WorldIssue[] = [];
  const collision = new CollisionWorld();
  for (const t of world.map.tiles) {
    const props = world.propsOf(t);
    boxes(t).forEach((list, i) => {
      collision.addBoxes(list);
      for (const b of list) {
        const [ex, ez] = extent(b);
        const o = checks.overhang;
        if (b.x - ex < t.minX - o || b.x + ex > t.maxX + o || b.z - ez < t.minZ - o || b.z + ez > t.maxZ + o)
          issues.push({
            tile: t.id,
            check: 'overhang',
            message: `${props[i]?.kind ?? 'prop'} ${i} reaches more than ${o} m past the tile`,
          });
      }
    });
  }
  checkRoads(world, collision, checks, issues);
  issues.push(...checkRoadLogic(world, collision, points.lots ?? []));
  checkReach(world, collision, points, checks, issues);
  return issues;
}

/** World-space half-extents of a rotated box. */
function extent(b: BoxCollider): [number, number] {
  const c = Math.abs(Math.cos(b.rot)),
    s = Math.abs(Math.sin(b.rot));
  return [c * b.hw + s * b.hd, s * b.hw + c * b.hd];
}

const out = { x: 0, z: 0 };
const blocked = (c: CollisionWorld, x: number, z: number, r: number): boolean => c.resolve(x, z, r, out);

function checkRoads(world: World, collision: CollisionWorld, checks: Checks, issues: WorldIssue[]): void {
  const step = 0.25;
  world.map.def.roads.forEach((r, ri) => {
    for (const [a, b] of legs(world.map.lines[ri] ?? [])) {
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const [ux, uz] = [(b.x - a.x) / len, (b.z - a.z) / len];
      for (let t = 0.5; t < len; t += 1) {
        let run = 0,
          best = 0;
        for (let w = -r.width / 2 + step / 2; w < r.width / 2; w += step) {
          run = blocked(collision, a.x + ux * t - uz * w, a.z + uz * t + ux * w, 0.01) ? 0 : run + step;
          best = Math.max(best, run);
        }
        if (best + 1e-6 < checks.roadLane) {
          const [x, z] = [a.x + ux * t, a.z + uz * t];
          const tile = world.map.tileAt(x, z)?.id ?? '?';
          issues.push({
            tile,
            check: 'road',
            message: `the road at (${x.toFixed(1)}, ${z.toFixed(1)}) has only ${best.toFixed(2)} m free`,
          });
          t += 4; // one report per blockage, not one per metre
        }
      }
    }
  });
}

/** Open ground reached from home, on a 1 m grid over the map. */
interface Reach {
  at(x: number, z: number): boolean;
}

/** Checks home, then flood-fills open ground (1 m cells) from it and checks what it reached. */
function checkReach(world: World, collision: CollisionWorld, points: WorldPoints, checks: Checks, issues: WorldIssue[]): void {
  const home = world.map.home;
  const hp = points.home;
  if (world.map.tileAt(hp.x, hp.z) !== home)
    issues.push({ tile: home.id, check: 'home', message: `home (${hp.x}, ${hp.z}) isn't in the home tile` });
  if (blocked(collision, hp.x, hp.z, checks.agent)) issues.push({ tile: home.id, check: 'home', message: 'home is blocked by a prop' });
  const reach = flood(world, collision, hp, checks.agent);
  checkCrossings(world, reach, issues);
  for (const p of points.targets) {
    let ok = false;
    const r = p.r + checks.reach;
    for (let x = Math.floor(p.x - r); x <= p.x + r && !ok; x++)
      for (let z = Math.floor(p.z - r); z <= p.z + r && !ok; z++)
        ok = reach.at(x + 0.5, z + 0.5) && Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) <= r;
    if (!ok) issues.push({ tile: world.map.tileAt(p.x, p.z)?.id ?? '?', check: 'reach', message: `${p.label} can't be reached` });
  }
}

const STEPS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function flood(world: World, collision: CollisionWorld, from: { x: number; z: number }, agent: number): Reach {
  const { minX, minZ, maxX, maxZ } = world.map.bounds;
  const w = Math.round(maxX - minX),
    h = Math.round(maxZ - minZ);
  const reached = new Uint8Array(w * h);
  const start = Math.floor(from.x - minX) + Math.floor(from.z - minZ) * w;
  const queue = [start];
  reached[start] = 1;
  for (let c = queue.pop(); c !== undefined; c = queue.pop()) {
    const i = c % w,
      j = (c - i) / w;
    for (const [di, dj] of STEPS) {
      const ni = i + di,
        nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
      const n = nj * w + ni;
      if (reached[n] || blocked(collision, minX + ni + 0.5, minZ + nj + 0.5, agent)) continue;
      reached[n] = 1;
      queue.push(n);
    }
  }
  return {
    at: (x, z) => {
      const i = Math.floor(x - minX),
        j = Math.floor(z - minZ);
      return i >= 0 && j >= 0 && i < w && j < h && reached[j * w + i] === 1;
    },
  };
}

/** Every shared tile edge has a reached cell pair across it. */
function checkCrossings(world: World, reach: Reach, issues: WorldIssue[]): void {
  const size = world.map.def.tileSize;
  for (const t of world.map.tiles)
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
    ] as const) {
      const n = world.map.at(t.col + dc, t.row + dr);
      if (!n) continue;
      let ok = false;
      for (let a = 0.5; a < size && !ok; a++)
        ok = dc
          ? reach.at(t.maxX - 0.5, t.minZ + a) && reach.at(t.maxX + 0.5, t.minZ + a)
          : reach.at(t.minX + a, t.maxZ - 0.5) && reach.at(t.minX + a, t.maxZ + 0.5);
      if (!ok) issues.push({ tile: t.id, check: 'crossing', message: `no way across to "${n.id}"` });
    }
}
