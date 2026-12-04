import { entityExists, hasComponent } from 'bitecs';
import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import { dangerAt, WorldMap } from '../../world';
import { getClock } from '../time';
import type { Simulation } from '../simulation';
import type { Zombies } from '.';
import { gridOf } from '../grid/hook';
import { tidesOf } from '../tides/hook';

/** Seconds between looks at where Rook is. */
const EVERY = 1;
/** Roamers never appear closer to Rook than this (out of sight), metres. */
const MIN_GAP = 26;
/** Roamers further than this from Rook wander off the map (they're let go), metres. */
const LET_GO = 120;
/** How far a roamer wanders from where it appeared, metres. */
const LEASH = 8;
/** Most roamers about at once. */
const MAX = 48;

/**
 * Day roamers (B31, GAME_PLAN §4.1 danger rings): zombies that wander the map by day, more of them
 * the further a tile is from home. When Rook comes within a tile of one, it gets its ring's number of
 * walkers and runners (once a day), on open ground out of his sight; roamers he's left far behind
 * are let go. Home's ring has none, so the start stays calm. Seeded by the map, the tile and the day,
 * so a tile's roamers are the same on every replay. Tiles with sea, marsh or flood shallows also hide
 * the Drowned (B33), lurking where the water is wading-deep.
 */
export function registerRoamers(
  sim: Simulation,
  content: Content,
  zombies: Zombies,
  rook: number,
  home: { x: number; z: number },
): { count(): number } {
  const def = content.maps.get(content.balance.world.map);
  if (def.danger.length === 0) return { count: () => 0 };
  const map = new WorldMap(def);
  const { Transform: T } = sim.c;
  const visited = new Map<string, number>();
  const roamers: number[] = [];
  const out = { x: 0, z: 0 };
  let next = 0;

  const open = (x: number, z: number) =>
    !sim.collision.resolve(x, z, 0.6, out, true) && !(sim.water && sim.water.depth(x, z) >= sim.water.wade);

  const lurk = content.balance.zombies.drownedPerTile;
  const hasDrowned = content.zombies.has('drowned');
  const hasCrawler = content.zombies.has('crawler');
  const hasScreamer = content.zombies.has('screamer');
  /** Wading-deep water of the sea, a marsh or a flood (B33): where the Drowned wait. */
  const shallows = (x: number, z: number) => {
    const kind = map.water.bodyAt(x, z)?.kind;
    if (kind !== 'sea' && kind !== 'marsh' && kind !== 'flood') return false;
    const d = map.depthAt(x, z);
    return d >= 0.35 && d <= 1.3 && !sim.collision.resolve(x, z, 0.6, out, true);
  };
  /** The Drowned lurking in a tile's shallows, out of Rook's sight. */
  const drown = (tile: ReturnType<WorldMap['ring']>[number], rng: Rng, rx: number, rz: number) => {
    if (!hasDrowned) return;
    let placed = 0;
    for (let tries = 0; tries < lurk * 20 && placed < lurk && roamers.length < MAX; tries++) {
      const x = rng.range(tile.minX + 1, tile.maxX - 1),
        z = rng.range(tile.minZ + 1, tile.maxZ - 1);
      if (Math.hypot(x - rx, z - rz) < MIN_GAP || !shallows(x, z)) continue;
      roamers.push(zombies.spawn('drowned', x, z, LEASH / 2));
      placed++;
    }
  };

  const populate = (tile: ReturnType<WorldMap['ring']>[number], day: number, rx: number, rz: number) => {
    const cx = (tile.minX + tile.maxX) / 2,
      cz = (tile.minZ + tile.maxZ) / 2;
    const ring = dangerAt(def, home, cx, cz);
    const rng = new Rng(`${def.seed}/${tile.id}/roamers/${day}`);
    let placed = 0;
    // A lit zone draws more (B46); a tide that passed swept them along (B47).
    const want = Math.round(ring.roamers * (gridOf(sim)?.drawAt(cx, cz) ?? 1) * (tidesOf(sim)?.sweptAt(cx, cz) ?? 1));
    for (let tries = 0; tries < want * 12 && placed < want && roamers.length < MAX; tries++) {
      const x = rng.range(tile.minX + 2, tile.maxX - 2),
        z = rng.range(tile.minZ + 2, tile.maxZ - 2);
      if (Math.hypot(x - rx, z - rz) < MIN_GAP || !open(x, z)) continue;
      const roll = rng.next();
      const kind = kindOf(roll, ring, hasCrawler, hasScreamer);
      roamers.push(zombies.spawn(kind, x, z, LEASH));
      placed++;
    }
    if (ring.roamers > 0) drown(tile, rng, rx, rz);
  };

  /** Lets go of the dead and the far behind. */
  const letGo = (rx: number, rz: number) => {
    for (let i = roamers.length - 1; i >= 0; i--) {
      const e = roamers[i]!;
      const here = entityExists(sim.world, e) && hasComponent(sim.world, e, zombies.Zombie);
      if (!here || Math.hypot((T.x[e] ?? 0) - rx, (T.z[e] ?? 0) - rz) > LET_GO) {
        if (here) sim.despawn(e);
        roamers.splice(i, 1);
      }
    }
  };

  sim.addSystem('zombies/roamers', (ctx) => {
    const now = sim.tick * ctx.dt;
    if (now < next) return;
    next = now + EVERY;
    const rx = T.x[rook] ?? 0,
      rz = T.z[rook] ?? 0;
    letGo(rx, rz);
    const clock = getClock(sim);
    if (clock && clock.phase() !== 'day') return;
    const day = clock?.day() ?? 1;
    const { col, row } = map.cellOf(rx, rz);
    for (const t of map.ring(col, row, 1)) {
      if (visited.get(t.id) === day) continue;
      visited.set(t.id, day);
      populate(t, day, rx, rz);
    }
  });
  return { count: () => roamers.length };
}

/** A roamer's kind from a roll: runners, then Crawlers (hiding in the grass, B45), then Screamers (B52), else walkers. */
function kindOf(roll: number, ring: { runners: number; crawlers: number; screamers: number }, crawler: boolean, screamer: boolean): string {
  if (roll < ring.runners) return 'runner';
  if (roll < ring.runners + ring.crawlers && crawler) return 'crawler';
  if (roll >= ring.runners + ring.crawlers && roll < ring.runners + ring.crawlers + ring.screamers && screamer) return 'screamer';
  return 'walker';
}
