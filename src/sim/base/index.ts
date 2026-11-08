import type { Content } from '../../content';
import { getNav } from '../ai/nav';
import type { BoxCollider } from '../collision';
import { getCombat } from '../combat';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

declare module '../../core/events' {
  interface GameEventMap {
    /** A wall took a blow (`hp` after it). Reused object. */
    'base/wallHit': { wall: number; hp: number; x: number; z: number };
    'base/wallBroken': { wall: number; x: number; z: number };
    /** A breached wall stands again. */
    'base/wallRebuilt': { wall: number };
    'base/backpackDropped': { x: number; z: number };
    'base/backpackRecovered': { x: number; z: number };
  }
}

/** Collision tag for wall boxes (static world is 0). */
const WALL_TAG = 1;

interface Walls {
  /** One box per wall (centre, half-length, half-thickness, yaw). */
  box: readonly BoxCollider[];
  hp: Float32Array;
  max: Float32Array;
  /** 1 while standing. */
  active: Uint8Array;
}

interface Backpack {
  x: number;
  z: number;
  /** Weapon index and durability Rook had when he went down. */
  weapon: number;
  durability: number;
}

export interface BaseHandle {
  id: string;
  home: { x: number; z: number };
  walls: Walls;
  /** The dropped backpack, or null. */
  backpack(): Backpack | null;
  /** Wall Rook is repairing this tick, or −1. */
  repairing(): number;
  /** The closest damaged or breached wall within repair reach of (x, z), or −1. */
  repairable(x: number, z: number): number;
  standing(): number;
}

/**
 * Rook's home base (B10, BUILD_PLAN.md §5.9): wall segments from `content/bases/` with HP. Zombies
 * batter them (`ai/wallHit`); at 0 HP a segment breaks (collider and nav block gone). Holding
 * interact next to a wall repairs it; a breached one stands again at `rebuildFraction` of its HP.
 * Going down drops a backpack with the weapon; Rook gets up at home and walks over to recover it.
 */
export function registerBase(sim: Simulation, content: Content, baseId: string, player: PlayerHandle): BaseHandle {
  const def = content.bases.get(baseId);
  const rules = content.balance.base;
  const combat = getCombat(sim, content);
  const nav = getNav(sim, { fieldSize: content.balance.ai.flowFieldSize, wallCost: rules.wallCost });
  const { Transform: T, Velocity: V, Body } = sim.c;
  const count = def.walls.length;
  const walls: Walls = {
    box: def.walls.map((w) => ({ x: w.x, z: w.z, hw: w.length / 2, hd: rules.wallThickness / 2, rot: w.rot })),
    hp: Float32Array.from(def.walls.map((w) => w.hp)),
    max: Float32Array.from(def.walls.map((w) => w.hp)),
    active: new Uint8Array(count),
  };
  const colliders = new Int32Array(count);
  const raise = (i: number) => {
    colliders[i] = sim.collision.addBox(walls.box[i]!, WALL_TAG);
    walls.active[i] = 1;
    nav.setWall(i, walls.box[i]!, true);
  };
  for (let i = 0; i < count; i++) raise(i);
  player.home.x = def.home.x;
  player.home.z = def.home.z;
  T.x[player.eid] = T.px[player.eid] = def.home.x; // the night starts at home
  T.z[player.eid] = T.pz[player.eid] = def.home.z;
  let backpack: Backpack | null = null;
  let repairing = -1;
  const hitEvent = { wall: 0, hp: 0, x: 0, z: 0 };

  sim.events.on('ai/wallHit', (h) => {
    const i = h.wall;
    if (i < 0 || i >= count || !walls.active[i]) return; // already down (the swing was mid-air)
    walls.hp[i] = Math.max(0, walls.hp[i]! - h.damage);
    const b = walls.box[i]!;
    hitEvent.wall = i;
    hitEvent.hp = walls.hp[i]!;
    hitEvent.x = T.x[h.eid]!;
    hitEvent.z = T.z[h.eid]!;
    sim.events.emit('base/wallHit', hitEvent);
    if (walls.hp[i]! > 0) return;
    sim.collision.remove(colliders[i]!);
    walls.active[i] = 0;
    nav.setWall(i, b, false);
    sim.events.emit('base/wallBroken', { wall: i, x: b.x, z: b.z });
  });

  sim.events.on('player/down', (d) => {
    const A = player.Attack;
    if (A.weapon[d.eid]! < 0) return; // nothing to drop: an older backpack stays where it was
    backpack = { x: d.x, z: d.z, weapon: A.weapon[d.eid]!, durability: A.durability[d.eid]! };
    player.attack.equip(d.eid, null);
    sim.events.emit('base/backpackDropped', { x: d.x, z: d.z });
  });

  /** Distance from (x, z) to wall i's centre line. */
  const wallDist = (i: number, x: number, z: number): number => {
    const b = walls.box[i]!;
    const c = Math.cos(b.rot),
      s = Math.sin(b.rot);
    const dx = x - b.x,
      dz = z - b.z;
    const lx = c * dx - s * dz,
      lz = s * dx + c * dz;
    return Math.hypot(Math.max(0, Math.abs(lx) - b.hw), lz);
  };

  /** A breached wall can't stand back up through someone. */
  const clear = (i: number): boolean => {
    const b = walls.box[i]!;
    for (const o of combat.grid.query(b.x, b.z, b.hw + 1))
      if (!combat.isDead(o) && wallDist(i, T.x[o]!, T.z[o]!) < b.hd + Body.radius[o]! + 0.05) return false;
    return true;
  };

  /** The closest damaged or breached wall within repair reach of (x, z), or −1. */
  const repairable = (x: number, z: number): number => {
    let best = -1,
      bestD = rules.repairReach;
    for (let i = 0; i < count; i++) {
      if (walls.hp[i]! >= walls.max[i]! && walls.active[i]) continue;
      const d = wallDist(i, x, z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const repair = (ctx: SimContext, e: number): void => {
    const best = repairable(T.x[e]!, T.z[e]!);
    if (best < 0) return;
    repairing = best;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    const b = walls.box[best]!;
    T.rot[e] = Math.atan2(b.x - T.x[e]!, b.z - T.z[e]!);
    const threshold = walls.max[best]! * rules.rebuildFraction;
    const hp = Math.min(walls.max[best]!, walls.hp[best]! + rules.repairRate * ctx.dt);
    if (walls.active[best]) walls.hp[best] = hp;
    else if (hp < threshold) walls.hp[best] = hp;
    else if (clear(best)) {
      walls.hp[best] = threshold;
      raise(best);
      ctx.events.emit('base/wallRebuilt', { wall: best });
    } else walls.hp[best] = threshold; // waits for whoever's in the way
  };

  // After the player's controls (which set his state), before combat effects and movement.
  sim.addSystem(
    'base/player',
    (ctx) => {
      repairing = -1;
      const e = player.eid;
      if (combat.isDead(e)) return;
      const state = player.Player.state[e];
      const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
      if (player.Player.interact[e] && !busy) repair(ctx, e);
      if (backpack && Math.hypot(T.x[e]! - backpack.x, T.z[e]! - backpack.z) <= rules.backpackPickup) {
        player.attack.restore(e, backpack.weapon, backpack.durability);
        ctx.events.emit('base/backpackRecovered', { x: backpack.x, z: backpack.z });
        backpack = null;
      }
    },
    MOVEMENT_ORDER - 5,
  );

  return {
    id: def.id,
    home: def.home,
    walls,
    backpack: () => backpack,
    repairing: () => repairing,
    repairable,
    standing: () => walls.active.reduce((n, a) => n + a, 0),
  };
}
