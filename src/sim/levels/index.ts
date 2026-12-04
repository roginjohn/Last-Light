import { hasComponent } from 'bitecs';
import * as v from 'valibot';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { setLevelHook } from '../base/levelHook';
import { getCombat } from '../combat';
import { knowsTech } from '../crafting/tech';
import type { Inventory } from '../inventory';
import { persist } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { survivorCount } from '../survivors/hook';
import { getClock } from '../time';
import { peekZombies } from '../zombies';

type Rules = NonNullable<Content['balance']['levels']>;
type Level = Rules['levels'][number];

/** Why the next level can't be reached now (B51): at the top, at night, a need unmet, the cost. */
type LevelRefusal = 'top' | 'night' | 'needs' | 'cost';

/** One thing a level asks, and whether it's met (the safehouse's card). */
export interface NeedView {
  kind: 'tech' | 'piece' | 'walls' | 'survivors';
  /** The tech or structure id; for walls, the tier. */
  what: string;
  have: number;
  need: number;
  met: boolean;
}

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): the next level, for nothing and whatever it asks. */
    'levels/debugRaise': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** The base reached a new level (B51). */
    'levels/raised': { level: number; name: string };
    'levels/refused': { reason: LevelRefusal };
    /** A watchtower saw zombies coming at night: how many, from which side of home. */
    'levels/warning': { count: number; dir: string };
  }
}

/** Base levels as the UI and the render see them (B51). */
export interface BaseLevels {
  level(): number;
  /** This level's entry, and the next one (null at the top). */
  current(): Level;
  next(): Level | null;
  /** What the next level asks, each with whether it's met. */
  needs(): NeedView[];
  why(): LevelRefusal | null;
  /** How many of an item Rook can pay with: the backpack and the home stash. */
  have(item: string): number;
  /** Whether (x, z) is at the safehouse door. */
  near(x: number, z: number): boolean;
  /** 0..1 while E is held at the door, or null. */
  holding(): number | null;
  version(): number;
}

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** Which side of home (x, z) is on, in words (+x east, +z south). */
export function sideOf(home: { x: number; z: number }, x: number, z: number): string {
  const a = Math.atan2(z - home.z, x - home.x);
  return COMPASS[(Math.round(a / (Math.PI / 4)) + 8) % 8]!;
}

/**
 * Base levels (B51, GAME_PLAN §8.3, ADR 0056). Home starts at level 1 with its safehouse, a cabin in
 * the yard. Holding E at the safehouse's door raises the base a level when that level's needs are
 * met (tech, pieces standing, walls of a tier, survivors) and its cost is paid (the backpack, then
 * the stash), by day. Each level widens the build area, raises the wall cap and lets new pieces in
 * (the med station, the bunkhouse, watchtowers, decor); level 5 adds a bed and a radio channel.
 * Watchtowers call out zombies coming at night; the med station heals Rook and mends survivors;
 * decor cheers them up. All of it reaches the startup modules through the level hook.
 */
export function registerLevels(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): BaseLevels | null {
  const rules = content.balance.levels;
  if (!rules) return null;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const W = base.walls;
  const e = player.eid;
  const top = rules.levels.length;
  let level = 1,
    held = 0,
    pressed = false,
    version = 0,
    sinceWarning = Infinity;
  const bump = () => version++;
  const entry = (n: number) => rules.levels[Math.max(0, Math.min(top, n) - 1)]!;
  const next = () => (level < top ? entry(level + 1) : null);
  const S = rules.safehouse;
  const near = (x: number, z: number) => Math.hypot(x - S.door.x, z - S.door.z) <= rules.reach;

  // The safehouse blocks like any building.
  sim.collision.addBox({ x: S.x, z: S.z, hw: S.w / 2, hd: S.d / 2, rot: S.rot });

  const atHome = (i: number) =>
    W.exists[i] && W.active[i] && Math.hypot(W.box[i]!.x - base.home.x, W.box[i]!.z - base.home.z) <= entry(level).radius + 1;
  const standing = (id: string) => W.box.filter((_, i) => atHome(i) && W.structure[i] === id).length;
  const where = (id: string) => W.box.filter((_, i) => atHome(i) && W.structure[i] === id);
  const wallsOfTier = (tier: number) =>
    W.box.filter((_, i) => {
      if (!atHome(i) || !content.structures.has(W.structure[i]!)) return false;
      const s = content.structures.get(W.structure[i]!);
      return (s.kind === 'wall' || s.kind === 'gate') && s.tier >= tier;
    }).length;
  const decor = () =>
    W.box.filter((_, i) => atHome(i) && content.structures.has(W.structure[i]!) && content.structures.get(W.structure[i]!).tab === 'decor')
      .length;

  const have = (item: string) => inventory.backpack.count(item) + (inventory.stash?.count(item) ?? 0);
  const needs = (): NeedView[] => {
    const l = next();
    if (!l) return [];
    const n = l.needs;
    const out: NeedView[] = [];
    for (const t of n.tech) {
      const k = knowsTech(sim, content, t) ? 1 : 0;
      out.push({ kind: 'tech', what: t, have: k, need: 1, met: k === 1 });
    }
    for (const p of n.pieces) {
      const h = standing(p.structure);
      out.push({ kind: 'piece', what: p.structure, have: h, need: p.count, met: h >= p.count });
    }
    if (n.walls) {
      const h = wallsOfTier(n.walls.tier);
      out.push({ kind: 'walls', what: String(n.walls.tier), have: h, need: n.walls.count, met: h >= n.walls.count });
    }
    if (n.survivors > 0) {
      const h = survivorCount(sim);
      out.push({ kind: 'survivors', what: '', have: h, need: n.survivors, met: h >= n.survivors });
    }
    return out;
  };
  const night = () => {
    const p = getClock(sim)?.phase();
    return p === 'night' || p === 'dusk';
  };
  const why = (): LevelRefusal | null => {
    const l = next();
    if (!l) return 'top';
    if (night()) return 'night';
    if (!needs().every((n) => n.met)) return 'needs';
    return l.cost.every((c) => have(c.item) >= c.count) ? null : 'cost';
  };
  base.claim((x, z) => near(x, z));

  const pay = (l: Level) => {
    for (const c of l.cost) {
      const left = c.count - inventory.backpack.remove(c.item, c.count);
      if (left > 0) inventory.stash?.remove(c.item, left);
    }
    inventory.bump();
  };
  const raise = (ctx: SimContext, free = false) => {
    const l = next();
    if (!l) return;
    if (!free) pay(l);
    level = l.level;
    bump();
    noise.emit(S.door.x, S.door.z, rules.noise, sim.tick * ctx.dt, true);
    ctx.events.emit('levels/raised', { level, name: l.name });
  };

  /** Holding E at the door with free hands: the next level, if it can be reached. */
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint || player.Player.seated[e];
    const on = !combat.isDead(e) && !busy && !!player.Player.interact[e] && near(x, z);
    if (on && !pressed) {
      const no = why();
      if (no) ctx.events.emit('levels/refused', { reason: no });
    }
    pressed = on;
    if (!on || why() !== null) return void (held = 0);
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < rules.hold) return;
    held = 0;
    raise(ctx);
  };

  /** At night a watchtower calls out the zombies within its range, by the side of home they're on. */
  const watch = (ctx: SimContext) => {
    sinceWarning += ctx.dt;
    const z = peekZombies(sim);
    if (!z || getClock(sim)?.phase() !== 'night' || sinceWarning < rules.watch.every) return;
    const seen = new Set<number>();
    let nearest = -1,
      best = Infinity;
    for (const b of where(rules.watch.structure))
      for (const o of combat.grid.query(b.x, b.z, rules.watch.range)) {
        if (seen.has(o) || combat.isDead(o) || !hasComponent(sim.world, o, z.Zombie)) continue;
        const d = Math.hypot(T.x[o]! - b.x, T.z[o]! - b.z);
        if (d > rules.watch.range) continue;
        seen.add(o);
        if (d < best) [nearest, best] = [o, d];
      }
    if (nearest < 0) return;
    sinceWarning = 0;
    ctx.events.emit('levels/warning', { count: seen.size, dir: sideOf(base.home, T.x[nearest]!, T.z[nearest]!) });
  };

  /** Beside a med station Rook heals (not while down). */
  const heal = (ctx: SimContext) => {
    const hp = combat.Health;
    if (combat.isDead(e) || hp.hp[e]! >= hp.max[e]!) return;
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    if (!where(rules.med.structure).some((b) => Math.hypot(b.x - x, b.z - z) <= rules.med.reach)) return;
    hp.hp[e] = Math.min(hp.max[e]!, hp.hp[e]! + rules.med.heal * ctx.dt);
  };

  sim.addSystem(
    'levels',
    (ctx) => {
      for (const c of ctx.commands) if (c.type === 'levels/debugRaise') raise(ctx, true);
      work(ctx);
      watch(ctx);
      heal(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'levels',
    schema: v.object({ level: v.number() }),
    save: () => ({ level }),
    load: (d) => {
      level = Math.max(1, Math.min(top, Math.floor(d.level)));
      held = 0;
      bump();
    },
  });

  setLevelHook(sim, {
    level: () => level,
    radius: () => entry(level).radius,
    walls: () => entry(level).walls,
    limit: (id) => entry(level).limits[id],
    beds: (standingOf) => Object.entries(rules.beds).reduce((n, [id, k]) => n + standingOf(id) * k, 0) + entry(level).beds,
    channels: () => rules.levels.filter((l) => l.level <= level).reduce((n, l) => n + l.channels, 0),
    morale: () => {
      const n = Math.min(rules.decor.max, decor());
      return { bonus: n * rules.decor.per, happy: n >= rules.decor.happy };
    },
    mend: () => (standing(rules.med.structure) > 0 ? rules.med.mend : 0),
    guardReach: () => (standing(rules.watch.structure) > 0 ? rules.watch.guard : 1),
  });

  return {
    level: () => level,
    current: () => entry(level),
    next,
    needs,
    why,
    have,
    near,
    holding: () => (held > 0 ? Math.min(1, held / rules.hold) : null),
    version: () => version,
  };
}
