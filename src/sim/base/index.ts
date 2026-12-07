import type { Content } from '../../content';
import * as v from 'valibot';
import { persist, S } from '../persist';
import type { Structure } from '../../content/schemas';
import { getNav, navArea } from '../ai/nav';
import { modifiersOf } from '../progression/modifiers';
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
    /** Walls were built, upgraded or demolished (B17): views rebuild. */
    'base/changed': { wall: number; what: 'built' | 'upgraded' | 'demolished' | 'damaged' | 'repaired' | 'loaded' | 'moved' };
  }
}

/** Collision tag for wall boxes (static world is 0). */
const WALL_TAG = 1;
/** Most wall segments a base can ever have (ids aren't reused; the renderer allocates this many). */
export const MAX_WALLS = 256;

/**
 * The base's wall segments (B10; built and upgraded from B17). Ids are stable: a demolished wall
 * leaves a hole (`exists` 0) so the nav grid, the AI and the renderer can keep using ids.
 */
interface Walls {
  /** One box per wall (centre, half-length, half-thickness, yaw). */
  box: BoxCollider[];
  /** Grid position: centre (whole metres) and orientation (0 along x, 1 along z). */
  cell: { x: number; z: number; rot: 0 | 1 }[];
  /** Structure id (wall or gate of some tier). */
  structure: string[];
  hp: number[];
  max: number[];
  /** 1 while standing (0 = breached). */
  active: number[];
  /** 1 for gates: Rook walks through, zombies must break them (B14). */
  gate: number[];
  /**
   * 1 for every piece that isn't a wall or gate: crafting stations (B18), power, lights and traps (B23).
   * They aren't defenses (rating, weakest wall) and a breach near them wrecks them a bit.
   */
  station: number[];
  /** 1 for pieces with a collider (everything but traps, which lie on the ground, B23). */
  solid: number[];
  /** 0 once demolished. */
  exists: number[];
}

export interface BaseHandle {
  id: string;
  home: { x: number; z: number };
  walls: Walls;
  /** Wall Rook is repairing this tick, or −1. */
  repairing(): number;
  /** The closest damaged or breached wall within repair reach of (x, z), or −1. */
  repairable(x: number, z: number): number;
  /**
   * Whether holding interact at (x, z) does something base-related: a repair, or what another module
   * claims (refuelling, rearming a trap, B23). Scavenging gives way to it.
   */
  claimed(x: number, z: number): boolean;
  /** Lets a module claim the interact key where it has something to do (B23). */
  claim(at: (x: number, z: number) => boolean): void;
  /** Walls standing (gates included; stations aren't walls). */
  standing(): number;
  /** Walls that exist (standing or breached; gates included, stations not). */
  count(): number;
  /** Defense rating (B17, GAME_PLAN §8.1): from the HP of standing walls and gates, plus armed traps and lit lights (B23). */
  rating(): number;
  /** Adds to the defense rating (traps and lights, B23). */
  addRating(points: () => number): void;
  /** Whether a structure is a piece of that kind (B23). A placeholder for a piece this build doesn't know (B62) reads as yard. */
  kindOf(wall: number): Structure['kind'];
  /**
   * The wall or gate with the least HP (a breach counts as 0), or −1 with none. Stations don't
   * count. `standingOnly` skips breached segments (Scout guards a wall that still stands, B24).
   */
  weakest(standingOnly?: boolean): number;
  /** How many of a structure stand (stations at work, B18). */
  standingOf(structure: string): number;
  /** The wall whose box (x, z) is on or nearest within `reach`, or −1. */
  wallAt(x: number, z: number, reach?: number): number;
  /**
   * Damage that isn't a zombie's blow (a breach wrecking stations, B19): HP drops, and at 0 the piece
   * stops standing (repair it as usual). Emits `base/changed` ("damaged"), never `base/wallBroken`.
   */
  damage(wall: number, amount: number): void;
  /** Building's hands on the walls (B17, `sim/base/build`). */
  edit: {
    add(ctx: SimContext, s: Structure, x: number, z: number, rot: 0 | 1): number;
    upgrade(ctx: SimContext, wall: number, s: Structure): void;
    remove(ctx: SimContext, wall: number): void;
    /** Moves a piece to another cell, as it is (its id, HP and state stay; B64 load fix-up). */
    move(ctx: SimContext, wall: number, x: number, z: number, rot: 0 | 1): void;
  };
}

/** One segment as a save holds it (B21). */
interface SavedWall {
  x: number;
  z: number;
  rot: 0 | 1;
  structure: string;
  hp: number;
  max: number;
  active: boolean;
  exists: boolean;
}

/** A wall segment's box from its grid cell. */
export function wallBox(x: number, z: number, rot: 0 | 1, length: number, thickness: number): BoxCollider {
  return { x, z, hw: length / 2, hd: thickness / 2, rot: rot * (Math.PI / 2) };
}

/** Pieces walked over, with no collider: traps, plots (beds, fields, the greenhouse) and yard pieces (B42: the scarecrow; B44: the lightning rod). */
const flat = (s: Structure) => s.kind === 'trap' || s.kind === 'bed' || s.kind === 'yard';

const bases = new WeakMap<Simulation, BaseHandle>();

/** The simulation's base, if one was registered (scavenging gives way to wall repair, B14; building, B17). */
export function getBase(sim: Simulation): BaseHandle | undefined {
  return bases.get(sim);
}

/**
 * Rook's home base (B10, BUILD_PLAN.md §5.9): wall and gate segments (structures, B17) with HP.
 * Zombies batter them (`ai/wallHit`); at 0 HP a segment breaks (collider and nav block gone).
 * Holding interact next to a wall repairs it; a breached one stands again at `rebuildFraction` of
 * its HP. Rook gets up here after going down (his dropped bag is the inventory's business, B13).
 */
export function registerBase(sim: Simulation, content: Content, baseId: string, player: PlayerHandle): BaseHandle {
  const def = content.bases.get(baseId);
  const rules = content.balance.base;
  const build = content.balance.build;
  const combat = getCombat(sim, content);
  const nav = getNav(sim, {
    fieldSize: content.balance.ai.flowFieldSize,
    wallCost: rules.wallCost,
    area: navArea(content.maps.get(content.balance.world.map)),
  });
  const { Transform: T, Velocity: V, Body } = sim.c;
  const walls: Walls = { box: [], cell: [], structure: [], hp: [], max: [], active: [], gate: [], station: [], solid: [], exists: [] };
  const bonus: (() => number)[] = [];
  const claims: ((x: number, z: number) => boolean)[] = [];
  /** A structure's footprint: 2 m long, a wall's thickness deep (stations are deeper, B18). */
  const boxOf = (s: Structure, x: number, z: number, rot: 0 | 1) => wallBox(x, z, rot, build.segment, s.depth ?? rules.wallThickness);
  const colliders: number[] = [];
  const mods = modifiersOf(sim);

  const raise = (i: number) => {
    walls.active[i] = 1;
    if (!walls.solid[i]) return; // a trap: nothing to bump into
    colliders[i] = sim.collision.addBox(walls.box[i]!, WALL_TAG, walls.gate[i] === 1);
    nav.setWall(i, walls.box[i]!, true);
  };
  const lower = (i: number) => {
    if (!walls.active[i]) return;
    walls.active[i] = 0;
    if (!walls.solid[i]) return;
    sim.collision.remove(colliders[i]!);
    nav.setWall(i, walls.box[i]!, false);
  };
  const piece = (s: Structure) => s.kind !== 'wall' && s.kind !== 'gate';
  const add = (s: Structure, x: number, z: number, rot: 0 | 1): number => {
    const i = walls.box.length;
    walls.box.push(boxOf(s, x, z, rot));
    walls.cell.push({ x, z, rot });
    walls.structure.push(s.id);
    walls.hp.push(s.hp);
    walls.max.push(s.hp);
    walls.active.push(0);
    walls.gate.push(s.kind === 'gate' ? 1 : 0);
    walls.station.push(piece(s) ? 1 : 0);
    walls.solid.push(flat(s) ? 0 : 1);
    walls.exists.push(1);
    colliders.push(-1);
    raise(i);
    return i;
  };
  for (const w of def.walls) add(content.structures.get(w.structure), w.x, w.z, w.rot);

  player.home.x = def.home.x;
  player.home.z = def.home.z;
  T.x[player.eid] = T.px[player.eid] = def.home.x; // the night starts at home
  T.z[player.eid] = T.pz[player.eid] = def.home.z;
  let repairing = -1;
  const hitEvent = { wall: 0, hp: 0, x: 0, z: 0 };

  sim.events.on('ai/wallHit', (h) => {
    const i = h.wall;
    if (i < 0 || i >= walls.box.length || !walls.exists[i] || !walls.active[i]) return; // already down (the swing was mid-air)
    walls.hp[i] = Math.max(0, walls.hp[i]! - h.damage);
    const b = walls.box[i]!;
    hitEvent.wall = i;
    hitEvent.hp = walls.hp[i]!;
    hitEvent.x = h.eid >= 0 ? T.x[h.eid]! : b.x; // a simulated siege's blows have no zombie (B38)
    hitEvent.z = h.eid >= 0 ? T.z[h.eid]! : b.z;
    sim.events.emit('base/wallHit', hitEvent);
    if (walls.hp[i]! > 0) return;
    lower(i);
    sim.events.emit('base/wallBroken', { wall: i, x: b.x, z: b.z });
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

  const nearest = (x: number, z: number, reach: number, want: (i: number) => boolean): number => {
    let best = -1,
      bestD = reach;
    for (let i = 0; i < walls.box.length; i++) {
      if (!walls.exists[i] || !want(i)) continue;
      const d = wallDist(i, x, z);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  /** The closest damaged or breached wall within repair reach of (x, z), or −1. */
  const repairable = (x: number, z: number): number =>
    nearest(x, z, rules.repairReach, (i) => walls.hp[i]! < walls.max[i]! || !walls.active[i]);

  const repair = (ctx: SimContext, e: number): void => {
    const best = repairable(T.x[e]!, T.z[e]!);
    if (best < 0) return;
    repairing = best;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    const b = walls.box[best]!;
    T.rot[e] = Math.atan2(b.x - T.x[e]!, b.z - T.z[e]!);
    const threshold = walls.max[best]! * rules.rebuildFraction;
    const hp = Math.min(walls.max[best]!, walls.hp[best]! + mods.apply('repair.rate', rules.repairRate) * ctx.dt);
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
    },
    MOVEMENT_ORDER - 5,
  );

  const existing = () => walls.exists.flatMap((x, i) => (x ? [i] : []));
  /** Home's own walls (an outpost's few walls stand far off, B38: they're no part of its rating or weakest wall). */
  const homeWall = (i: number) => {
    const b = walls.box[i];
    return !!b && Math.hypot(b.x - def.home.x, b.z - def.home.z) <= build.radius + 2;
  };
  const defenses = () => existing().filter((i) => !walls.station[i] && homeWall(i));
  const handle: BaseHandle = {
    id: def.id,
    home: def.home,
    walls,
    repairing: () => repairing,
    repairable,
    claimed: (x, z) => repairable(x, z) >= 0 || claims.some((c) => c(x, z)),
    claim: (at) => claims.push(at),
    standing: () => defenses().filter((i) => walls.active[i]).length,
    count: () => defenses().length,
    rating: () =>
      Math.round((defenses().reduce((n, i) => n + (walls.active[i] ? walls.hp[i]! : 0), 0) * build.ratingPerHp) / 100) +
      bonus.reduce((n, f) => n + f(), 0),
    addRating: (points) => bonus.push(points),
    kindOf: (i) => (content.structures.has(walls.structure[i] ?? '') ? content.structures.get(walls.structure[i]!).kind : 'yard'),
    weakest: (standingOnly = false) => {
      let best = -1;
      for (const i of defenses()) {
        if (standingOnly && !walls.active[i]) continue;
        const hp = walls.active[i] ? walls.hp[i]! : 0;
        if (best < 0 || hp < (walls.active[best] ? walls.hp[best]! : 0)) best = i;
      }
      return best;
    },
    standingOf: (id) => existing().filter((i) => walls.active[i] && walls.structure[i] === id).length,
    wallAt: (x, z, reach = 1) => nearest(x, z, reach, () => true),
    damage: (i, amount) => {
      if (!walls.exists[i] || !walls.active[i] || amount <= 0) return;
      walls.hp[i] = Math.max(0, walls.hp[i]! - amount);
      if (walls.hp[i] === 0) lower(i);
      sim.events.emit('base/changed', { wall: i, what: 'damaged' });
    },
    edit: {
      add(ctx, s, x, z, rot) {
        const i = add(s, x, z, rot);
        walls.hp[i] = walls.max[i] = mods.apply('structure.hp', s.hp); // Hard walls (B20): built from now on
        ctx.events.emit('base/changed', { wall: i, what: 'built' });
        return i;
      },
      upgrade(ctx, i, s) {
        walls.structure[i] = s.id;
        walls.hp[i] = walls.max[i] = mods.apply('structure.hp', s.hp); // rebuilt in the better material: full health
        walls.gate[i] = s.kind === 'gate' ? 1 : 0;
        if (walls.active[i]) lower(i);
        raise(i);
        ctx.events.emit('base/changed', { wall: i, what: 'upgraded' });
      },
      remove(ctx, i) {
        lower(i);
        walls.exists[i] = 0;
        ctx.events.emit('base/changed', { wall: i, what: 'demolished' });
      },
      move(ctx, i, x, z, rot) {
        const s = content.structures.get(walls.structure[i]!);
        const up = walls.active[i] === 1;
        if (up) lower(i);
        walls.box[i] = boxOf(s, x, z, rot);
        walls.cell[i] = { x, z, rot };
        if (up) raise(i);
        ctx.events.emit('base/changed', { wall: i, what: 'moved' });
      },
    },
  };
  /** Placeholders for pieces this build doesn't know (B62), by id: what the save said, to write back. */
  const foreign = new Map<number, SavedWall>();
  const placeholder = (i: number, w: SavedWall) => {
    foreign.set(i, { ...w });
    // Over one of the base's own pieces (a newer tier of a starting wall): this build keeps its own piece standing.
    if (i < walls.box.length) return;
    walls.box.push({ x: w.x, z: w.z, hw: 0, hd: 0, rot: 0 });
    walls.cell.push({ x: w.x, z: w.z, rot: w.rot });
    walls.structure.push('');
    walls.hp.push(0);
    walls.max.push(0);
    walls.active.push(0);
    walls.gate.push(0);
    walls.station.push(1);
    walls.solid.push(0);
    walls.exists.push(0); // like a demolished piece: every system skips it
    colliders.push(-1);
  };
  // Saves (B21): every segment in id order (built, upgraded, breached or demolished since the start).
  persist(sim, {
    key: 'base',
    schema: v.array(
      v.object({
        x: S.int,
        z: S.int,
        rot: v.picklist([0, 1]),
        structure: v.string(),
        hp: S.num,
        max: S.num,
        active: v.boolean(),
        exists: v.boolean(),
      }),
    ),
    save: () =>
      walls.box.map(
        (_, i) =>
          foreign.get(i) ?? {
            ...walls.cell[i]!,
            structure: walls.structure[i]!,
            hp: walls.hp[i]!,
            max: walls.max[i]!,
            active: walls.active[i] === 1,
            exists: walls.exists[i] === 1,
          },
      ),
    load: (list) => list.forEach((w, i) => restore(i, w)),
  });
  /**
   * One saved segment back in place: added if new, rebuilt if its structure changed, standing or not.
   * A piece this build doesn't know (saved by a newer build, then rolled back) holds its id as a
   * placeholder (B62): nothing to see, bump into or defend, and saved back as it came. Ids are
   * positions, so skipping it would shift (and lose) every piece after it.
   */
  const restore = (i: number, w: SavedWall) => {
    if (i > walls.box.length) return;
    if (!content.structures.has(w.structure)) return placeholder(i, w);
    foreign.delete(i);
    const s = content.structures.get(w.structure);
    if (i === walls.box.length) add(s, w.x, w.z, w.rot);
    if (walls.active[i]) lower(i);
    walls.box[i] = boxOf(s, w.x, w.z, w.rot);
    walls.cell[i] = { x: w.x, z: w.z, rot: w.rot };
    walls.structure[i] = s.id;
    walls.gate[i] = s.kind === 'gate' ? 1 : 0;
    walls.station[i] = piece(s) ? 1 : 0;
    walls.solid[i] = flat(s) ? 0 : 1;
    walls.max[i] = w.max;
    walls.hp[i] = Math.min(w.max, w.hp);
    walls.exists[i] = w.exists ? 1 : 0;
    if (w.exists && w.active) raise(i);
    sim.events.emit('base/changed', { wall: i, what: 'loaded' });
  };
  bases.set(sim, handle);
  return handle;
}
