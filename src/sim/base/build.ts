import type { Content } from '../../content';
import type { Structure } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { knowsTech } from '../crafting/tech';
import { modifiersOf } from '../progression/modifiers';
import { getOutposts } from '../outposts/handle';
import { MAX_WALLS, wallBox, type BaseHandle } from './index';
import { journalOf } from '../journal/hook';
import { levelOf } from './levelHook';
import { WorldMap } from '../../world';

/** Where a piece goes: its structure and grid cell (centre in whole metres; rot 0 along x, 1 along z). */
export interface Piece {
  structure: string;
  x: number;
  z: number;
  rot: 0 | 1;
}

/**
 * Why a build action isn't allowed (shown on the ghost and the card):
 * night (no building while the horde is out), area (too far from home), overlap (another wall is
 * there), blocked (a building, car, tree or rock), occupied (someone stands there), maze (it would
 * seal home off from the outside, GAME_PLAN §8.1), cost (missing materials), top (no higher tier),
 * breached (repair it first), limit (the base has as many segments as it can), tech (a station whose
 * tech isn't learned yet, B18), level (a piece the base level doesn't allow yet, B51), set (a journal
 * set's decor before the set is complete, B53), road (a station, light or yard piece on the street; walls,
 * gates and traps may block it, B64), unknown (no such structure or wall).
 */
export type Refusal =
  | 'night'
  | 'area'
  | 'overlap'
  | 'blocked'
  | 'occupied'
  | 'maze'
  | 'cost'
  | 'top'
  | 'breached'
  | 'limit'
  | 'tech'
  | 'level'
  | 'set'
  | 'road'
  | 'unknown';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Build mode opened or closed: dusk slows while it's open (the B12 hook). */
    'build/mode': { open: boolean };
    'build/place': Piece;
    'build/upgrade': { wall: number };
    'build/demolish': { wall: number };
    /** Debug (`?debug=1`, tests): puts a piece down free, without the checks. */
    'build/debugPlace': Piece;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'build/refused': { reason: Refusal };
    /** Materials given back for a demolished wall. */
    'build/refund': { items: { item: string; count: number }[] };
    /**
     * Pieces a save had standing on what is now a road (B64: the street moved) were moved into the
     * yard; those with no room left were taken down and their full cost put in the stash.
     */
    'build/relocated': { moved: number; stashed: number };
  }
}

export interface Building {
  check(p: Piece): Refusal | null;
  checkUpgrade(wall: number): Refusal | null;
  checkDemolish(wall: number): Refusal | null;
  /** How many of an item Rook has for building (backpack and stash). */
  have(item: string): number;
  /** What demolishing a structure gives back. */
  refundOf(s: Structure): { item: string; count: number }[];
  /** Whether build mode is open. */
  open(): boolean;
}

/**
 * Building v1 (B17, GAME_PLAN §8.1, BUILD_PLAN §5.11): 2 m walls and gates on a 1 m grid, their ends
 * meeting at grid points (the sockets). Every action is a sim command, checked before anything is
 * paid: inside the build area, not over another wall or the static world or someone standing
 * there, affordable (backpack, then stash), and **maze-safe**: home must still reach the outside
 * through gates. Upgrading pays the next tier's cost and rebuilds at full health; demolishing gives
 * back `refund` of the current tier's cost. Building makes noise. No building at night.
 * Power pieces and lights place like stations; traps too, but they never close a path (B23).
 */
export function registerBuilding(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory): Building {
  const rules = content.balance.build;
  const thickness = content.balance.base.wallThickness;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Body, Transform: T } = sim.c;
  const W = base.walls;
  let modeOpen = false;

  const have = (item: string) => inventory.backpack.count(item) + (inventory.stash?.count(item) ?? 0);
  const affordable = (s: Structure) => s.cost.every((c) => have(c.item) >= c.count);
  const pay = (s: Structure) => {
    for (const c of s.cost) {
      const left = c.count - inventory.backpack.remove(c.item, c.count);
      if (left > 0) inventory.stash?.remove(c.item, left);
    }
    inventory.bump();
  };
  const mods = modifiersOf(sim);
  /** What demolishing gives back: `refund` of the cost (Salvager adds to it, B20), rounded down, at most all of it. */
  const refundOf = (s: Structure) => {
    const share = Math.min(1, mods.apply('build.refund', rules.refund));
    return s.cost.map((c) => ({ item: c.item, count: Math.floor(c.count * share) })).filter((c) => c.count > 0);
  };
  const night = () => getClock(sim)?.phase() === 'night';
  /** Half the depth of a structure's footprint (walls: the wall's thickness; stations are deeper, B18). */
  const halfDepth = (id: string) => (content.structures.has(id) ? (content.structures.get(id).depth ?? thickness) : thickness) / 2;
  /** Footprints as boxes on the grid: (x0, z0, x1, z1). Quarter turns keep them axis-aligned. */
  const rect = (x: number, z: number, rot: 0 | 1, hd: number) => {
    const hw = rules.segment / 2;
    return rot === 0 ? [x - hw, z - hd, x + hw, z + hd] : [x - hd, z - hw, x + hd, z + hw];
  };
  const live = (i: number) => i >= 0 && i < W.box.length && W.exists[i] === 1;

  /** Two walls on the same edge, or crossing in the middle (they may meet at the sockets). */
  const wallsClash = (c: { x: number; z: number; rot: 0 | 1 }, p: Piece): boolean => {
    if (c.rot !== p.rot) return Math.abs(c.x - p.x) < rules.segment / 2 && Math.abs(c.z - p.z) < rules.segment / 2;
    const along = p.rot === 0 ? Math.abs(c.x - p.x) : Math.abs(c.z - p.z);
    const across = p.rot === 0 ? c.z - p.z : c.x - p.x;
    return across === 0 && along < rules.segment;
  };
  /** Footprints that overlap (more than touching). */
  const rectsClash = (a: number[], b: number[]): boolean =>
    a[0]! < b[2]! - 0.01 && b[0]! < a[2]! - 0.01 && a[1]! < b[3]! - 0.01 && b[1]! < a[3]! - 0.01;
  /** Another wall in the way; a piece (a station, power, light or trap; B18, B23) can't touch anything, so its whole footprint is checked. */
  const overlaps = (p: Piece): boolean => {
    const kind = content.structures.get(p.structure).kind;
    const station = kind !== 'wall' && kind !== 'gate';
    const a = rect(p.x, p.z, p.rot, halfDepth(p.structure));
    for (let i = 0; i < W.box.length; i++) {
      if (!W.exists[i]) continue;
      const c = W.cell[i]!;
      const clash = station || W.station[i] ? rectsClash(a, rect(c.x, c.z, c.rot, W.box[i]!.hd)) : wallsClash(c, p);
      if (clash) return true;
    }
    return false;
  };
  /** The static world (buildings, cars, trees, rocks) under the footprint: probes along it, in rows across a station's depth. */
  const blocked = (p: Piece): boolean => {
    const out = { x: 0, z: 0 };
    const half = rules.segment / 2;
    const hd = halfDepth(p.structure);
    const r = Math.min(hd, thickness / 2);
    const rows = hd > r ? [r - hd, 0, hd - r] : [0];
    for (const off of rows)
      for (let t = -1; t <= 1.0001; t += 0.25) {
        const x = p.x + (p.rot === 0 ? t * half : off),
          z = p.z + (p.rot === 1 ? t * half : off);
        if (sim.collision.resolve(x, z, r + 0.02, out, true)) return true;
      }
    return false;
  };
  /** Someone (Rook, a zombie) inside the segment's box. */
  const occupied = (p: Piece): boolean => {
    const half = rules.segment / 2;
    const hd = halfDepth(p.structure);
    for (const o of combat.grid.query(p.x, p.z, half + 1)) {
      if (combat.isDead(o)) continue;
      const along = p.rot === 0 ? T.x[o]! - p.x : T.z[o]! - p.z,
        across = p.rot === 0 ? T.z[o]! - p.z : T.x[o]! - p.x;
      if (Math.hypot(Math.max(0, Math.abs(along) - half), Math.max(0, Math.abs(across) - hd)) < Body.radius[o]! + 0.05) return true;
    }
    return false;
  };
  /**
   * Maze safety: with the piece in place, can Rook still get from home to the outside (past the
   * build area) through open ground and gates? A flood fill on 0.5 m cells around home, each tested
   * with Rook's own radius against the collision world (static boxes and standing walls; gates let
   * him through) and the new piece. The nav grid is too coarse for this: it inflates walls for the
   * horde, which closes a 2 m gate.
   */
  const mazeSafe = (p: Piece, s: Structure): boolean => {
    const r = content.balance.player.radius;
    const STEP = 0.5;
    const half = Math.ceil(((levelOf(sim)?.radius() ?? rules.radius) + 4) / STEP);
    const piece =
      s.kind === 'gate' || s.kind === 'trap' || s.kind === 'bed' ? null : wallBox(p.x, p.z, p.rot, rules.segment, halfDepth(s.id) * 2);
    const pc = piece ? Math.cos(piece.rot) : 0,
      ps = piece ? Math.sin(piece.rot) : 0;
    const out = { x: 0, z: 0 };
    const hx = Math.round(base.home.x / STEP),
      hz = Math.round(base.home.z / STEP);
    const open = (cx: number, cz: number) => {
      const x = cx * STEP,
        z = cz * STEP;
      if (piece) {
        const dx = x - piece.x,
          dz = z - piece.z;
        const lx = pc * dx - ps * dz,
          lz = ps * dx + pc * dz;
        if (Math.hypot(Math.max(0, Math.abs(lx) - piece.hw), Math.max(0, Math.abs(lz) - piece.hd)) < r) return false;
      }
      return !sim.collision.resolve(x, z, r, out, false, true);
    };
    const key = (cx: number, cz: number) => (cz - hz + half) * (2 * half + 1) + (cx - hx + half);
    const seen = new Set<number>([key(hx, hz)]);
    const queue: [number, number][] = [[hx, hz]];
    for (let next = queue.pop(); next; next = queue.pop()) {
      const [cx, cz] = next;
      if (Math.abs(cx - hx) >= half || Math.abs(cz - hz) >= half) return true; // out past the base area
      for (const [nx, nz] of [
        [cx + 1, cz],
        [cx - 1, cz],
        [cx, cz + 1],
        [cx, cz - 1],
      ] as const) {
        const k = key(nx, nz);
        if (seen.has(k) || !open(nx, nz)) continue;
        seen.add(k);
        queue.push([nx, nz]);
      }
    }
    return false;
  };

  /**
   * Away from home, a claimed outpost's ground (B38) takes walls and gates only, a few of them
   * (`outposts.walls`); anywhere else is out of the build area.
   */
  const outpostRoom = (p: Piece, s: Structure): 'ok' | 'area' | 'limit' => {
    const o = getOutposts(sim)?.areaAt(p.x, p.z);
    if (!o || (s.kind !== 'wall' && s.kind !== 'gate')) return 'area';
    const half = (content.balance.outposts?.size ?? 0) / 2;
    const there = W.box.filter((b, i) => W.exists[i] && Math.abs(b.x - o.x) <= half + 1 && Math.abs(b.z - o.z) <= half + 1).length;
    return there >= (content.balance.outposts?.walls ?? 0) ? 'limit' : 'ok';
  };

  /**
   * The base level's caps at home (B51): wall and gate segments near home, and a piece's own limit
   * (watchtowers).
   */
  const homeFull = (s: Structure, walls: number, limit: number | undefined): boolean => {
    const r = (levelOf(sim)?.radius() ?? rules.radius) + 1;
    const near = (i: number) => W.exists[i] && Math.hypot(W.box[i]!.x - base.home.x, W.box[i]!.z - base.home.z) <= r;
    const kindOf = (i: number) => (content.structures.has(W.structure[i]!) ? content.structures.get(W.structure[i]!).kind : '');
    if ((s.kind === 'wall' || s.kind === 'gate') && W.box.filter((_, i) => near(i) && /^(wall|gate)$/.test(kindOf(i))).length >= walls)
      return true;
    return limit !== undefined && W.box.filter((_, i) => near(i) && W.structure[i] === s.id).length >= limit;
  };

  /**
   * The map's roads (B64): a station, light, bed or yard piece can't stand on one; walls, gates and
   * traps can (barricading the street is fair). Read from the map the run is on.
   */
  const mapId = content.balance.world.map;
  let roads: WorldMap | null | undefined;
  const onRoad = (p: Piece): boolean => {
    if (roads === undefined) roads = content.maps.has(mapId) ? new WorldMap(content.maps.get(mapId)) : null;
    if (!roads) return false;
    const [x0, z0, x1, z1] = rect(p.x, p.z, p.rot, halfDepth(p.structure)) as [number, number, number, number];
    for (let x = x0; x <= x1 + 1e-6; x += (x1 - x0) / 4)
      for (let z = z0; z <= z1 + 1e-6; z += (z1 - z0) / 2) if (roads.roadDistance(x, z) < 0) return true;
    return false;
  };
  const keepsOffRoads = (s: Structure) => s.kind !== 'wall' && s.kind !== 'gate' && s.kind !== 'trap';

  /** The ground itself: not over another wall, the static world or someone standing there. */
  const ground = (p: Piece): Refusal | null => (overlaps(p) ? 'overlap' : blocked(p) ? 'blocked' : occupied(p) ? 'occupied' : null);

  /** Where it stands: off the roads if it has to be, then the ground itself. */
  const site = (p: Piece, s: Structure): Refusal | null => (keepsOffRoads(s) && onRoad(p) ? 'road' : ground(p));

  const check = (p: Piece): Refusal | null => {
    if (!content.structures.has(p.structure) || !Number.isInteger(p.x) || !Number.isInteger(p.z)) return 'unknown';
    const s = content.structures.get(p.structure);
    if (s.tech && !knowsTech(sim, content, s.tech)) return 'tech';
    const lv = levelOf(sim);
    if (s.level && (lv?.level() ?? 1) < s.level) return 'level';
    if (s.set && !journalOf(sim)?.complete(s.set)) return 'set';
    if (night()) return 'night';
    if (W.box.length >= MAX_WALLS) return 'limit';
    const home = Math.hypot(p.x - base.home.x, p.z - base.home.z) <= (lv?.radius() ?? rules.radius);
    const outpost = home ? 'ok' : outpostRoom(p, s);
    if (outpost !== 'ok') return outpost;
    if (home && lv && homeFull(s, lv.walls(), lv.limit(s.id))) return 'limit';
    return site(p, s) ?? (home && !mazeSafe(p, s) ? 'maze' : affordable(s) ? null : 'cost');
  };
  const checkUpgrade = (i: number): Refusal | null => {
    if (!live(i)) return 'unknown';
    const next = content.structures.get(W.structure[i]!).next;
    if (!next) return 'top';
    if (night()) return 'night';
    if (!W.active[i]) return 'breached';
    return affordable(content.structures.get(next)) ? null : 'cost';
  };
  const checkDemolish = (i: number): Refusal | null => (!live(i) ? 'unknown' : night() ? 'night' : null);

  const refuse = (ctx: SimContext, reason: Refusal) => ctx.events.emit('build/refused', { reason });
  const place = (ctx: SimContext, p: Piece) => {
    const why = check(p);
    if (why) return refuse(ctx, why);
    const s = content.structures.get(p.structure);
    pay(s);
    base.edit.add(ctx, s, p.x, p.z, p.rot);
    noise.emit(p.x, p.z, rules.noise, sim.tick * ctx.dt, true);
  };
  const upgrade = (ctx: SimContext, i: number) => {
    const why = checkUpgrade(i);
    if (why) return refuse(ctx, why);
    const next = content.structures.get(content.structures.get(W.structure[i]!).next!);
    pay(next);
    base.edit.upgrade(ctx, i, next);
    noise.emit(W.box[i]!.x, W.box[i]!.z, rules.noise, sim.tick * ctx.dt, true);
  };
  const demolish = (ctx: SimContext, i: number) => {
    const why = checkDemolish(i);
    if (why) return refuse(ctx, why);
    const items = refundOf(content.structures.get(W.structure[i]!));
    base.edit.remove(ctx, i);
    for (const r of items) {
      const left = inventory.give(r.item, r.count);
      if (left > 0) inventory.stash?.add(r.item, left, inventory.rules); // what doesn't fit goes to the stash
    }
    inventory.bump();
    ctx.events.emit('build/refund', { items });
  };

  /**
   * After a save loads (B64): pieces that stand on a road now (the street moved under them) move to
   * the nearest open cell to home, off the road, in the build area; with none left, they're taken
   * down and their whole cost goes to the stash. Ids, HP and state stay, so stations keep their jobs.
   */
  let loaded = false;
  sim.events.on('base/changed', (e) => {
    if (e.what === 'loaded' && e.wall >= 0) loaded = true;
  });
  const relocate = (ctx: SimContext) => {
    let moved = 0,
      stashed = 0;
    const radius = levelOf(sim)?.radius() ?? rules.radius;
    for (let i = 0; i < W.box.length; i++) {
      if (!W.exists[i] || !content.structures.has(W.structure[i]!)) continue;
      const s = content.structures.get(W.structure[i]!);
      const at = W.cell[i]!;
      if (!keepsOffRoads(s) || !onRoad({ structure: s.id, ...at })) continue;
      const spot = nearestSpot(s, radius, i);
      if (spot) {
        base.edit.move(ctx, i, spot.x, spot.z, spot.rot);
        moved++;
      } else {
        base.edit.remove(ctx, i);
        for (const c of s.cost) inventory.stash?.add(c.item, c.count, inventory.rules);
        inventory.bump();
        stashed++;
      }
    }
    if (moved + stashed > 0) ctx.events.emit('build/relocated', { moved, stashed });
  };
  /** The open cell nearest home for a piece (ignoring the piece itself), off the roads, or null. */
  const nearestSpot = (s: Structure, radius: number, self: number): Piece | null => {
    const cells: { x: number; z: number; d: number }[] = [];
    const r = Math.floor(radius);
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= radius) cells.push({ x: Math.round(base.home.x) + dx, z: Math.round(base.home.z) + dz, d });
      }
    cells.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
    const exists = W.exists[self]!;
    W.exists[self] = 0; // out of its own way while we look (its collider stands on the road it leaves)
    try {
      for (const c of cells)
        for (const rot of [0, 1] as const) {
          const p = { structure: s.id, x: c.x, z: c.z, rot };
          if (!onRoad(p) && !ground(p) && mazeSafe(p, s)) return p;
        }
      return null;
    } finally {
      W.exists[self] = exists;
    }
  };

  // Before the base's repairs and movement; commands only.
  sim.addSystem(
    'build/commands',
    (ctx) => {
      if (loaded) {
        loaded = false;
        relocate(ctx);
      }
      for (const c of ctx.commands) {
        if (c.type === 'build/mode') {
          modeOpen = c.payload.open;
          getClock(sim)?.slowdown('build', modeOpen);
        } else if (c.type === 'build/place') place(ctx, c.payload);
        else if (c.type === 'build/upgrade') upgrade(ctx, c.payload.wall);
        else if (c.type === 'build/demolish') demolish(ctx, c.payload.wall);
        else if (c.type === 'build/debugPlace' && content.structures.has(c.payload.structure))
          base.edit.add(ctx, content.structures.get(c.payload.structure), c.payload.x, c.payload.z, c.payload.rot);
      }
    },
    MOVEMENT_ORDER - 8,
  );

  return { check, checkUpgrade, checkDemolish, have, refundOf, open: () => modeOpen };
}
