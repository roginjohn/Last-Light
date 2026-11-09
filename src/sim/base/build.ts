import type { Content } from '../../content';
import type { Structure } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { MAX_WALLS, wallBox, type BaseHandle } from './index';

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
 * breached (repair it first), limit (the base has as many segments as it can), unknown (no such structure or wall).
 */
export type Refusal = 'night' | 'area' | 'overlap' | 'blocked' | 'occupied' | 'maze' | 'cost' | 'top' | 'breached' | 'limit' | 'unknown';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Build mode opened or closed: dusk slows while it's open (the B12 hook). */
    'build/mode': { open: boolean };
    'build/place': Piece;
    'build/upgrade': { wall: number };
    'build/demolish': { wall: number };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'build/refused': { reason: Refusal };
    /** Materials given back for a demolished wall. */
    'build/refund': { items: { item: string; count: number }[] };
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
  const refundOf = (s: Structure) =>
    s.cost.map((c) => ({ item: c.item, count: Math.floor(c.count * rules.refund) })).filter((c) => c.count > 0);
  const night = () => getClock(sim)?.phase() === 'night';
  const live = (i: number) => i >= 0 && i < W.box.length && W.exists[i] === 1;

  /** Another wall already on that edge, or crossing it in the middle. */
  const overlaps = (p: Piece): boolean => {
    const half = rules.segment / 2;
    for (let i = 0; i < W.box.length; i++) {
      if (!W.exists[i]) continue;
      const c = W.cell[i]!;
      if (c.rot === p.rot) {
        const along = p.rot === 0 ? Math.abs(c.x - p.x) : Math.abs(c.z - p.z);
        const across = p.rot === 0 ? c.z - p.z : c.x - p.x;
        if (across === 0 && along < rules.segment) return true;
      } else if (Math.abs(c.x - p.x) < half && Math.abs(c.z - p.z) < half) return true;
    }
    return false;
  };
  /** The static world (buildings, cars, trees, rocks) along the segment. */
  const blocked = (p: Piece): boolean => {
    const out = { x: 0, z: 0 };
    for (let t = -1; t <= 1.0001; t += 0.25) {
      const x = p.x + (p.rot === 0 ? t * (rules.segment / 2) : 0),
        z = p.z + (p.rot === 1 ? t * (rules.segment / 2) : 0);
      if (sim.collision.resolve(x, z, thickness / 2 + 0.02, out, true)) return true;
    }
    return false;
  };
  /** Someone (Rook, a zombie) inside the segment's box. */
  const occupied = (p: Piece): boolean => {
    const half = rules.segment / 2;
    for (const o of combat.grid.query(p.x, p.z, half + 1)) {
      if (combat.isDead(o)) continue;
      const along = p.rot === 0 ? T.x[o]! - p.x : T.z[o]! - p.z,
        across = p.rot === 0 ? T.z[o]! - p.z : T.x[o]! - p.x;
      if (Math.hypot(Math.max(0, Math.abs(along) - half), across) < thickness / 2 + Body.radius[o]! + 0.05) return true;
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
    const half = Math.ceil((rules.radius + 4) / STEP);
    const piece = s.kind === 'wall' ? wallBox(p.x, p.z, p.rot, rules.segment, thickness) : null;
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

  const check = (p: Piece): Refusal | null => {
    if (!content.structures.has(p.structure) || !Number.isInteger(p.x) || !Number.isInteger(p.z)) return 'unknown';
    const s = content.structures.get(p.structure);
    if (night()) return 'night';
    if (W.box.length >= MAX_WALLS) return 'limit';
    if (Math.hypot(p.x - base.home.x, p.z - base.home.z) > rules.radius) return 'area';
    if (overlaps(p)) return 'overlap';
    if (blocked(p)) return 'blocked';
    if (occupied(p)) return 'occupied';
    if (!mazeSafe(p, s)) return 'maze';
    return affordable(s) ? null : 'cost';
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

  // Before the base's repairs and movement; commands only.
  sim.addSystem(
    'build/commands',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'build/mode') {
          modeOpen = c.payload.open;
          getClock(sim)?.slowdown('build', modeOpen);
        } else if (c.type === 'build/place') place(ctx, c.payload);
        else if (c.type === 'build/upgrade') upgrade(ctx, c.payload.wall);
        else if (c.type === 'build/demolish') demolish(ctx, c.payload.wall);
      }
    },
    MOVEMENT_ORDER - 8,
  );

  return { check, checkUpgrade, checkDemolish, have, refundOf, open: () => modeOpen };
}
