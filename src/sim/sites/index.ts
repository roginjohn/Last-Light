import { entityExists } from 'bitecs';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import { getNight } from '../director';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import { modifiersOf } from '../progression/modifiers';
import { getScavenge } from '../scavenge';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { getZombies } from '../zombies';
import { debugSpot, doorBox, roomOf, siteLayouts, toWorld, type SiteRun } from './layout';
import { persistSites } from './save';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): Rook stands by a site's point, by a door (`door:N`, on its first room's side), or outside. */
    'sites/debugGo': { site: string; point?: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook walked into a signature site for the first time (B48). */
    'sites/entered': { site: string; name: string };
    /** Rook walked into a teach room (or any room with a hint) for the first time. */
    'sites/hint': { site: string; room: string; hint: string };
    /** Searched a point: what it gave, and its note if it has one. */
    'sites/searched': { site: string; point: string; name: string; items: { item: string; count: number }[]; note?: string };
    /** A door opened: by its key, or by the switch that powers it. */
    'sites/unlocked': { site: string; door: string; by: 'key' | 'switch' };
    /** The safe room's door barred (or unbarred). */
    'sites/barred': { site: string; door: string; barred: boolean };
    /** Rook slept on the safe room's cot. */
    'sites/slept': { site: string };
    /** The site's goal done (B48): its reward given; `effect` "water": the plant runs. */
    'sites/cleared': { site: string; name: string; effect?: 'water' };
    /** The running plant's water put in the stash at dawn. */
    'sites/water': { count: number };
  }
}

/** Something E does in a site: a point (search, switch, goal, cot), a locked door, the safe room's bar. */
type SiteTarget = { site: number; kind: 'point' | 'unlock' | 'bar'; i: number; x: number; z: number };
/** Why E can't do it yet: no key, no part, the power's off, the cot is for nights. */
type SiteWhy = 'key' | 'part' | 'power' | 'day' | null;

export interface Sites {
  list(): readonly SiteRun[];
  near(x: number, z: number): SiteTarget | null;
  why(t: SiteTarget): SiteWhy;
  /** Held E, 0..1, on what Rook is working (0 when nothing). */
  progress(): number;
  /** The site and room Rook is standing in, or null. */
  inside(x: number, z: number): { site: number; room: number } | null;
  /** Bumps when a door, a point or a site changes (the render redraws). */
  version(): number;
  /** Whether a door is shut now (locked, or barred). */
  shut(site: number, door: number): boolean;
}

/** A collision tag of its own: the nav grid stamps only untagged boxes, so an opened door is a way through again. */
const DOOR_TAG = 2;
/** Ticks between the cheaper checks (wake and sleep, rooms, worn armor). */
const EVERY = 5;

/**
 * Signature sites (B48, GAME_PLAN §4.2): a police station and a water treatment plant, set pieces
 * mostly inside. Each has a lock-and-key route (a key found in one room opens another; the plant's
 * shutter opens from its breaker once a fuse is fitted), a teach room that shows one threat on its
 * own before a test room asks the same with company, and a safe room with a door Rook can bar and a
 * cot to sleep through the night. Its residents come out when Rook is near and go back when he
 * leaves; the dead stay dead. The goal at the end gives its reward: the police armory's riot vest
 * (armor while worn), and the plant's water, in the stash every dawn once it runs.
 */
export function registerSites(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  player: PlayerHandle,
  base: BaseHandle,
  opts: { residents: boolean } = { residents: true },
): Sites | null {
  const rules = content.balance.sites;
  if (!rules) return null;
  const runs: SiteRun[] = siteLayouts(content).map((l) => ({
    ...l,
    used: new Set(),
    opened: new Set(),
    barred: new Set(),
    killed: new Set(),
    seen: new Set(),
    done: false,
    members: new Map(),
    boxes: new Map(),
  }));
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const mods = modifiersOf(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  let version = 0,
    held = 0,
    holding: string | null = null,
    worn = '',
    invSeen = -1;

  const locked = (s: SiteRun, i: number) => !!s.def.doors[i]?.lock && !s.opened.has(i);
  /** Adds or removes each door's collider to match: shut while locked or barred. */
  const sync = (s: SiteRun) => {
    s.def.doors.forEach((_, i) => {
      const shut = locked(s, i) || s.barred.has(i);
      const id = s.boxes.get(i);
      if (shut && id === undefined) {
        const b = doorBox(s, i);
        if (b) s.boxes.set(i, sim.collision.addBox(b, DOOR_TAG));
      } else if (!shut && id !== undefined) {
        sim.collision.remove(id);
        s.boxes.delete(i);
      }
    });
  };
  const bump = () => void version++;
  runs.forEach(sync);

  const inside = (x: number, z: number) => {
    for (let i = 0; i < runs.length; i++) {
      const s = runs[i]!;
      if (Math.hypot(x - s.at.x, z - s.at.z) > Math.hypot(s.plan.w, s.plan.d)) continue;
      const room = roomOf(s, x, z);
      if (room >= 0) return { site: i, room };
    }
    return null;
  };

  const targetsOf = (si: number, x: number, z: number): SiteTarget[] => {
    const s = runs[si]!;
    const here = roomOf(s, x, z);
    const out: SiteTarget[] = [];
    s.def.points.forEach((p, i) => {
      if ((p.kind !== 'bed' && s.used.has(i)) || (p.kind === 'goal' && s.done)) return;
      const w = toWorld(s, p.x, p.z);
      if (roomOf(s, w.x, w.z) === here) out.push({ site: si, kind: 'point', i, ...w });
    });
    s.plan.doors.forEach((d, i) => {
      const w = toWorld(s, d.x, d.z);
      if (locked(s, i)) out.push({ site: si, kind: 'unlock', i, ...w });
      else if (s.def.doors[i]?.bar && s.def.rooms[here]?.kind === 'safe' && (d.a === here || d.b === here))
        out.push({ site: si, kind: 'bar', i, ...w });
    });
    return out;
  };
  const near = (x: number, z: number): SiteTarget | null => {
    let best: SiteTarget | null = null,
      bd = rules.reach;
    runs.forEach((s, si) => {
      if (Math.hypot(x - s.at.x, z - s.at.z) > Math.hypot(s.plan.w, s.plan.d)) return;
      for (const t of targetsOf(si, x, z)) {
        const dt = Math.hypot(t.x - x, t.z - z);
        if (dt <= bd) [best, bd] = [t, dt];
      }
    });
    return best;
  };
  const night = () => {
    const p = getClock(sim)?.phase();
    return p === 'dusk' || p === 'night';
  };
  const why = (t: SiteTarget): SiteWhy => {
    const s = runs[t.site]!;
    if (t.kind === 'unlock') {
      const lock = s.def.doors[t.i]?.lock;
      if (!lock) return null;
      return 'item' in lock ? (inventory.backpack.count(lock.item) > 0 ? null : 'key') : 'power';
    }
    if (t.kind === 'bar') return null;
    const p = s.def.points[t.i]!;
    if (p.kind === 'switch') return p.needs && inventory.backpack.count(p.needs) <= 0 ? 'part' : null;
    if (p.kind === 'bed') return night() ? null : 'day';
    return null;
  };
  const holdOf = (t: SiteTarget) => {
    if (t.kind !== 'point') return rules.hold[t.kind];
    const k = runs[t.site]!.def.points[t.i]!.kind;
    return k === 'search' ? rules.hold.search : rules.hold[k];
  };
  const keyOf = (t: SiteTarget) => `${t.site}:${t.kind}:${t.i}`;
  base.claim((x, z) => near(x, z) !== null);

  const give = (items: readonly { item: string; count: number }[]) => {
    const left: { item: string; count: number }[] = [];
    for (const g of items) {
      const n = inventory.give(g.item, g.count);
      if (n > 0) left.push({ item: g.item, count: n });
    }
    if (left.length) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, left);
    inventory.bump();
  };
  const finish = (ctx: SimContext, t: SiteTarget) => {
    const s = runs[t.site]!;
    const id = s.def.id;
    if (t.kind === 'unlock') {
      const lock = s.def.doors[t.i]?.lock;
      if (!lock || !('item' in lock)) return;
      inventory.backpack.remove(lock.item, 1);
      inventory.bump();
      s.opened.add(t.i);
      ctx.events.emit('sites/unlocked', { site: id, door: s.def.doors[t.i]?.name ?? 'door', by: 'key' });
    } else if (t.kind === 'bar') {
      const barred = !s.barred.has(t.i);
      if (barred) s.barred.add(t.i);
      else s.barred.delete(t.i);
      ctx.events.emit('sites/barred', { site: id, door: s.def.doors[t.i]?.name ?? 'door', barred });
    } else {
      const p = s.def.points[t.i]!;
      if (p.kind === 'bed') {
        combat.Health.hp[e] = combat.Health.max[e] ?? 100;
        if (getNight(sim)) sim.commands.push('night/sleep', {});
        else getClock(sim)?.jumpTo('dawn');
        ctx.events.emit('sites/slept', { site: id });
      } else if (p.kind === 'switch') {
        if (p.needs) inventory.backpack.remove(p.needs, 1);
        inventory.bump();
        s.used.add(t.i);
        if (p.opens !== undefined) s.opened.add(p.opens);
        ctx.events.emit('sites/unlocked', { site: id, door: s.def.doors[p.opens ?? -1]?.name ?? 'door', by: 'switch' });
      } else {
        s.used.add(t.i);
        give(p.gives);
        if (p.kind === 'goal') {
          s.done = true;
          noise.emit(t.x, t.z, rules.goalNoise, sim.tick * ctx.dt, true);
          ctx.events.emit('sites/cleared', { site: id, name: s.def.name, ...(p.effect ? { effect: p.effect } : {}) });
        } else
          ctx.events.emit('sites/searched', { site: id, point: p.id, name: p.name, items: p.gives, ...(p.note ? { note: p.note } : {}) });
      }
    }
    sync(s);
    bump();
  };

  /** Holding E at a site's target: free hands, not fighting; a wall repair or a search goes first. */
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const st = player.Player.state[e];
    const busy =
      !player.Player.interact[e] ||
      combat.isDead(e) ||
      player.Player.seated[e] ||
      st === PlayerState.Dodge ||
      st === PlayerState.Attack ||
      st === PlayerState.Sprint ||
      base.repairable(x, z) >= 0 ||
      (getScavenge(sim)?.target() ?? -1) >= 0;
    const t = busy ? null : near(x, z);
    if (!t || why(t)) return void ((held = 0), (holding = null));
    const key = keyOf(t);
    if (holding !== key) [held, holding] = [0, key];
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(t.x - x, t.z - z);
    held += ctx.dt;
    if (held < holdOf(t)) return;
    [held, holding] = [0, null];
    finish(ctx, t);
  };

  /** Residents come out near Rook and go back when he's gone; the dead are counted. */
  const residents = (x: number, z: number) => {
    const zombies = opts.residents ? getZombies(sim, content) : null;
    runs.forEach((s) => {
      for (const [i, eid] of s.members)
        if (!entityExists(sim.world, eid) || combat.isDead(eid)) {
          s.killed.add(i);
          s.members.delete(i);
        }
      const d = Math.hypot(x - s.at.x, z - s.at.z);
      if (zombies && d <= rules.wake)
        s.def.residents.forEach((r, i) => {
          if (s.killed.has(i) || s.members.has(i)) return;
          const w = toWorld(s, r.x, r.z);
          s.members.set(i, zombies.spawn(r.zombie, w.x, w.z, 3));
        });
      else if (d > rules.sleep) {
        for (const eid of s.members.values()) if (entityExists(sim.world, eid)) sim.despawn(eid);
        s.members.clear();
        if (s.barred.size) {
          s.barred.clear(); // nobody's inside to hold the bar
          sync(s);
          bump();
        }
      }
    });
  };
  /** First steps into the building and into a room with a hint. */
  const rooms = (x: number, z: number) => {
    const at = inside(x, z);
    if (!at) return;
    const s = runs[at.site]!;
    if (s.seen.size === 0) sim.events.emit('sites/entered', { site: s.def.id, name: s.def.name });
    if (s.seen.has(at.room)) return;
    s.seen.add(at.room);
    const r = s.def.rooms[at.room];
    if (r?.hint) sim.events.emit('sites/hint', { site: s.def.id, room: r.name, hint: r.hint });
  };
  /** Worn armor (the riot vest): a modifier while it's in an equipment slot. */
  const armor = () => {
    if (inventory.version() === invSeen) return;
    invSeen = inventory.version();
    const on = rules.armor.filter((a) => inventory.equipment.count(a.item) > 0);
    const key = on.map((a) => a.item).join(',');
    if (key === worn) return;
    worn = key;
    if (on.length) mods.set('sites:armor', [{ stat: 'armor', op: 'add', value: on.reduce((n, a) => n + a.value, 0) }]);
    else mods.remove('sites:armor');
    sim.events.emit('progress/modifiers', {});
  };

  sim.events.on('time/phase', ({ phase }) => {
    if (phase !== 'dawn' || !inventory.stash) return;
    const running = runs.filter((s) => s.done && s.def.points.some((p) => p.kind === 'goal' && p.effect === 'water')).length;
    if (!running) return;
    let n = 0;
    for (const w of rules.water) {
      const c = w.count * running;
      n += c - inventory.stash.add(w.item, c, inventory.rules, inventory.wearOf(w.item));
    }
    inventory.bump();
    if (n > 0) sim.events.emit('sites/water', { count: n });
  });

  const go = (site: string, point?: string) => {
    const s = runs.find((r) => r.def.id === site);
    const at = s ? debugSpot(s, point) : null;
    if (!at) return;
    T.x[e] = T.px[e] = at.x;
    T.z[e] = T.pz[e] = at.z;
  };

  sim.addSystem(
    'sites',
    (ctx) => {
      for (const c of ctx.commands) if (c.type === 'sites/debugGo') go(c.payload.site, c.payload.point);
      work(ctx);
      if (sim.tick % EVERY !== 0) return;
      const x = T.x[e] ?? 0,
        z = T.z[e] ?? 0;
      residents(x, z);
      rooms(x, z);
      armor();
    },
    MOVEMENT_ORDER - 3,
  );

  persistSites(sim, runs, () => {
    runs.forEach(sync);
    worn = '';
    invSeen = -1;
    bump();
  });

  const sites: Sites = {
    list: () => runs,
    near,
    why,
    progress: () => {
      if (!holding) return 0;
      const [si, kind, i] = holding.split(':');
      const t = { site: Number(si), kind: kind as SiteTarget['kind'], i: Number(i), x: 0, z: 0 };
      return Math.min(1, held / holdOf(t));
    },
    inside,
    version: () => version,
    shut: (si, d) => {
      const s = runs[si];
      return !!s && (locked(s, d) || s.barred.has(d));
    },
  };
  return sites;
}
