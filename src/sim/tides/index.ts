import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import { WorldMap } from '../../world';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import { warnTonight } from '../director';
import { gridOf } from '../grid/hook';
import type { Inventory } from '../inventory';
import type { PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { getZombies } from '../zombies';
import { tideBodies } from './bodies';
import { persistTides } from './save';
import { buildTideGraph, nearestNode, walk, type TideGraph } from './graph';
import { setTidesHook, type TideForecast } from './hook';
import { advance, aim, form, newTide, pathLeft, steer, type Lure, type LureKind, type Tide, type TideWorld } from './tide';
import { registerTideWork, toDeck, type Bridge, type TideWork } from './work';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): puts the first tide at (x, z) with `size` zombies, spotted, heading home or anywhere. */
    'tides/debugPlace': { x: number; z: number; size: number; goal: 'home' | 'wander' };
    /** Two fireworks and a bridge charge in the pack (debug). */
    'tides/debugKit': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook saw a tide (B47): it's on the map now, with where it's heading. */
    'tides/spotted': { id: number; size: number };
    /** A tide turned toward a lure, or a lit zone at night (B47). `spotted`: Rook knows of it. */
    'tides/turned': { id: number; cause: LureKind | 'glow'; spotted: boolean };
    /** A tide reached home and camped (tonight's horde), or struck at nightfall (B47). */
    'tides/home': { id: number; size: number; what: 'camped' | 'struck' };
  }
}

/** Seconds between tide steps (they walk ~0.1 m/s). */
const STEP = 1;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export interface Tides {
  list(): readonly Tide[];
  graph(): TideGraph;
  lures(): readonly Lure[];
  bridges(): readonly Bridge[];
  blown(id: string): boolean;
  work: TideWork;
  /** The tides' walk run for `seconds` (no bodies): tests, and long skips. */
  advance(seconds: number): void;
  forecast(day: number): TideForecast | null;
  version(): number;
}

/**
 * Horde Tides (B47, GAME_PLAN §15.2, mockup 29): crowds of 100–300 that move like weather, about two
 * tiles a day along the tile graph (`graph.ts`). You can't kill a tide, but you can steer it:
 * - **lures** turn the tides within their pull (`tide.ts`, `work.ts`); a vehicle's horn too;
 * - **water** stops them: they cross the river only at bridges, and a blown bridge cuts the way;
 * - **lit zones** (B46) draw them at dusk and night.
 *
 * The radio forecasts the tide nearest home, and a lookout spots the ones around it. A tide that
 * reaches home camps there: that night it's the horde (the director plans the night bigger, from
 * its side). A tide passing through a tile sweeps the day roamers along (good looting after). Near
 * Rook it takes bodies (`bodies.ts`).
 */
export function registerTides(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  player: PlayerHandle,
  base: BaseHandle,
): Tides | null {
  const rules = content.balance.tides;
  if (!rules) return null;
  const def = content.maps.get(content.balance.world.map);
  const map = new WorldMap(def);
  const time = content.balance.time;
  const bridges: Bridge[] = rules.bridges.flatMap((b) => {
    const p = def.water.piers.find((x) => x.id === b.id);
    if (!p) return [];
    const end = (k: number) => (p.axis === 'x' ? { x: p.x + (k * p.len) / 2, z: p.z } : { x: p.x, z: p.z + (k * p.len) / 2 });
    return [{ id: b.id, name: b.name, x: p.x, z: p.z, len: p.len, width: p.width, axis: p.axis, ends: [end(-1), end(1)] }];
  });
  const g = buildTideGraph(
    {
      ...def,
      depth: (x, z) => map.water.depthAt(x, z, map.heightAt), // no piers: bridges are the graph's own edges
      road: (x, z) => map.roadDistance(x, z),
    },
    bridges,
    rules.graph,
  );
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const rook = player.eid;
  const { Transform: T } = sim.c;
  const home = base.home;
  const points = content.bases.get(base.id).spawnPoints;
  const blown = new Set<string>();
  const lures: Lure[] = [];
  const swept = new Map<number, number>();
  const beats = new Map<number, number>();
  const rng = new Rng(`${sim.seed}/tides`);
  const forecasts = new Map<number, TideForecast | null>();
  const causes = new Map<number, string>();
  let clock = 0,
    serial = 0,
    version = 0,
    wait = 0,
    warning = false,
    gridSeen = -1,
    lit: { x: number; z: number }[] = [],
    homeCost: Float64Array | null = null;
  const day = () => getClock(sim)?.day() ?? 1;
  const rookAt = () => ({ x: T.x[rook] ?? home.x, z: T.z[rook] ?? home.z });
  const tides: Tide[] = Array.from({ length: rules.count }, (_, i) => newTide(i));

  const w: TideWorld = {
    rules,
    g,
    blown,
    lures,
    home,
    homeNode: nearestNode(g, home.x, home.z),
    speed: (rules.tilesPerDay * def.tileSize) / (time.day + time.dusk + time.night + time.dawn),
    rng,
    now: () => clock,
    day,
    homeward: (n) => (homeCost ??= walk(g, w.homeNode, blown).cost)[n]! < Infinity,
    lampsOn: () => ['dusk', 'night'].includes(getClock(sim)?.phase() ?? ''),
    litZones: () => {
      const grid = gridOf(sim);
      if (grid && grid.version() !== gridSeen) {
        gridSeen = grid.version();
        lit = grid
          .map()
          .zones.filter((z) => z.lit)
          .map(({ area: [x0, z0, x1, z1] }) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }));
      }
      return lit;
    },
    swept: (n) => {
      const node = g.nodes[n]!;
      swept.set(node.row * def.cols + node.col, day());
    },
    turned: (t, cause) => {
      version++;
      if (causes.get(t.id) === cause) return;
      causes.set(t.id, cause);
      sim.events.emit('tides/turned', { id: t.id, cause, spotted: t.spotted });
    },
  };
  const bodies = tideBodies(sim, content, rules, getZombies(sim, content), rng);

  const lure = (kind: LureKind, x: number, z: number): boolean => {
    if (kind === 'alarm' && wailing(x, z)) return false;
    const r = rules.lures[kind];
    lures.push({ serial: ++serial, kind, x, z, until: clock + r.seconds, pull: r.pull });
    const placed = lures.filter((l) => l.kind !== 'horn');
    if (placed.length > rules.maxLures) lures.splice(lures.indexOf(placed[0]!), 1);
    version++;
    return true;
  };
  const wailing = (x: number, z: number) => lures.some((l) => l.kind === 'alarm' && l.until > clock && Math.hypot(l.x - x, l.z - z) < 1);
  /** Every tide re-plans its way (a bridge went or came back). */
  const reroute = () => {
    homeCost = null;
    for (const t of tides) if (t.size > 0 && t.goal) aim(w, t, t.goal.kind, t.goal.x, t.goal.z, t.goal.lure);
    version++;
  };
  const blow = (ctx: SimContext, id: string) => {
    const b = bridges.find((x) => x.id === id);
    if (!b || blown.has(id)) return;
    blown.add(id);
    sim.water?.blow(id, true);
    noise.emit(b.x, b.z, rules.charge.noise, sim.tick * ctx.dt, true);
    const r = rookAt();
    if (toDeck(b, r.x, r.z) <= rules.charge.blast && rules.charge.damage > 0) combat.hurt(ctx, rook, rules.charge.damage, 'trap');
    // A tide on the deck: the river takes half of it, the rest scrambles back.
    for (const t of tides) {
      const on = t.size > 0 && g.nodes[t.from]?.bridge === id && g.nodes[t.path[0] ?? -1]?.bridge === id;
      if (!on) continue;
      t.size = Math.ceil(t.size / 2);
      [t.x, t.z] = [g.nodes[t.from]!.x, g.nodes[t.from]!.z];
      t.path = [];
    }
    ctx.events.emit('tides/bridge', { id, name: b.name, what: 'blown' });
    reroute();
  };
  const rebuild = (id: string) => {
    const b = bridges.find((x) => x.id === id);
    if (!b || !blown.delete(id)) return;
    sim.water?.blow(id, false);
    sim.events.emit('tides/bridge', { id, name: b.name, what: 'rebuilt' });
    reroute();
  };
  const spotOne = (t: Tide) => {
    if (t.spotted) return;
    t.spotted = true;
    version++;
    sim.events.emit('tides/spotted', { id: t.id, size: t.size });
  };
  const spot = (x: number, z: number, range: number) => {
    const seen = tides.filter((t) => t.size > 0 && Math.hypot(t.x - x, t.z - z) <= range);
    seen.forEach(spotOne);
    return seen.length;
  };
  const work = registerTideWork(sim, content, rules, bridges, inventory, player, base, {
    lure,
    blown: (id) => blown.has(id),
    blow,
    rebuild,
    spot,
    wailing,
  });
  sim.events.on('vehicle/horn', ({ x, z }) => void lure('horn', x, z));

  /** The spawn point on the side the tide is on, and the night's budget × for its size. */
  const warnFor = (t: Tide) => {
    const p = points.reduce((a, b) =>
      (b.x - home.x) * (t.x - home.x) + (b.z - home.z) * (t.z - home.z) > (a.x - home.x) * (t.x - home.x) + (a.z - home.z) * (t.z - home.z)
        ? b
        : a,
    );
    return { point: p.id, budget: Math.min(rules.home.maxBudget, 1 + t.size / rules.home.perBudget) };
  };
  /** One step of the tides' walk: lures fade, each living tide steers and walks, comes home, or forms anew. */
  const walkStep = (dt: number) => {
    clock += dt;
    for (let i = lures.length - 1; i >= 0; i--) if (lures[i]!.until <= clock) lures.splice(i, 1);
    const d = day();
    for (const t of tides) {
      if (t.size <= 0) {
        if (d >= rules.from && (t.gone === 0 || d - t.gone >= rules.reform)) {
          form(w, t, rookAt(), rules.bodies.far * 2);
          version++;
        }
        continue;
      }
      if (t.members.length) continue; // near Rook it stands where its bodies are
      steer(w, t);
      if (advance(w, t, dt) && !t.camped) {
        t.camped = true;
        t.path = [];
        version++;
        sim.events.emit('tides/home', { id: t.id, size: t.size, what: 'camped' });
      }
    }
    // A camped tide is tonight's horde: the director plans the night on it (set by day, before dusk plans).
    const phase = getClock(sim)?.phase();
    const camped = tides.find((t) => t.size > 0 && t.camped);
    if (camped && (phase === 'day' || phase === 'dawn') && !camped.planned) {
      warnTonight(sim, warnFor(camped));
      camped.warned = warning = true;
    } else if (!camped && warning) {
      warnTonight(sim, null); // lured away before dusk
      warning = false;
    }
  };

  sim.events.on('time/phase', (ev) => {
    if (ev.phase === 'dusk') for (const t of tides) t.planned = t.camped && t.warned;
    if (ev.phase !== 'night') return;
    for (const t of tides) {
      if (!t.planned) continue;
      sim.events.emit('tides/home', { id: t.id, size: t.size, what: 'struck' });
      bodies.melt(t);
      Object.assign(t, newTide(t.id), { gone: ev.day });
      warning = false;
      version++;
    }
  });

  sim.addSystem(
    'tides',
    (ctx) => {
      for (const c of ctx.commands)
        if (c.type === 'tides/debugPlace') place(c.payload);
        else if (c.type === 'tides/debugKit') {
          inventory.give(rules.lures.firework.item, 2);
          inventory.give(rules.charge.item, 1);
          inventory.bump();
        }
      work.step(ctx);
      // Lures sound: zombies near one come too.
      const now = sim.tick * ctx.dt;
      for (const l of lures) {
        if (l.kind === 'horn') continue;
        const r = rules.lures[l.kind];
        if (r.noise <= 0 || (beats.get(l.serial) ?? -Infinity) + r.noiseEvery > now) continue;
        beats.set(l.serial, now);
        noise.emit(l.x, l.z, r.noise, now); // not Rook's: it doesn't make the night bigger
      }
      if ((wait -= ctx.dt) > 0) return;
      wait = STEP;
      walkStep(STEP);
      const r = rookAt();
      for (const t of tides) {
        if (t.size <= 0) continue;
        if (Math.hypot(t.x - r.x, t.z - r.z) <= rules.spot) spotOne(t);
        if (bodies.step(ctx, t, rook, STEP, day())) version++;
      }
      if (Math.round(clock) % 5 === 0) version++;
    },
    MOVEMENT_ORDER - 3,
  );

  const place = (p: { x: number; z: number; size: number; goal: 'home' | 'wander' }) => {
    const t = tides[0];
    const n = nearestNode(g, p.x, p.z);
    if (!t || n < 0) return;
    bodies.melt(t);
    Object.assign(t, newTide(t.id), { x: g.nodes[n]!.x, z: g.nodes[n]!.z, from: n, size: p.size });
    spotOne(t);
    if (p.goal === 'home') aim(w, t, 'home', home.x, home.z);
    version++;
  };

  const forecast = (d: number): TideForecast | null => {
    if (forecasts.has(d)) return forecasts.get(d) ?? null;
    const live = tides.filter((t) => t.size > 0);
    const homeward = live.filter((t) => t.camped || t.goal?.kind === 'home').sort((a, b) => pathLeft(w, a) - pathLeft(w, b));
    const t = homeward[0] ?? live.sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0];
    let out: TideForecast | null = null;
    if (t) {
      const dx = t.x - home.x,
        dz = t.z - home.z;
      const dir = COMPASS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8]!;
      const perDay = w.speed * (time.day + time.dusk + time.night + time.dawn);
      const days = t.camped ? 0 : t.goal?.kind === 'home' ? Math.max(1, Math.ceil(pathLeft(w, t) / perDay)) : null;
      out = { size: t.size, dir, dist: Math.round(Math.hypot(dx, dz)), days };
      spotOne(t);
    }
    forecasts.set(d, out);
    return out;
  };

  persistTides(
    sim,
    { tides, lures, blown, swept, work, bodies, reroute, water: (id) => sim.water?.blow(id, true) },
    {
      get: () => ({ clock, serial }),
      set: (c, s) => ([clock, serial] = [c, s]),
    },
  );

  setTidesHook(sim, {
    sweptAt: (x, z) => {
      const c = map.cellOf(x, z);
      const at = swept.get(c.row * def.cols + c.col);
      return at !== undefined && day() - at < rules.sweep.days ? rules.sweep.roamers : 1;
    },
    forecast,
    map: () => ({
      tides: tides
        .filter((t) => t.size > 0 && t.spotted)
        .map((t) => ({
          x: t.x,
          z: t.z,
          size: t.size,
          goal: t.camped ? 'home' : (t.goal?.kind ?? 'wander'),
          path: [{ x: t.x, z: t.z }, ...t.path.map((i) => ({ x: g.nodes[i]!.x, z: g.nodes[i]!.z }))],
        })),
      lures: lures.filter((l) => l.kind !== 'horn' && l.until > clock).map((l) => ({ x: l.x, z: l.z, kind: l.kind })),
      bridges: bridges.map((b) => ({ x: b.x, z: b.z, blown: blown.has(b.id) })),
    }),
    version: () => version,
  });

  return {
    list: () => tides,
    graph: () => g,
    lures: () => lures,
    bridges: () => bridges,
    blown: (id) => blown.has(id),
    work,
    advance: (seconds) => {
      for (let s = 0; s < seconds; s += STEP) walkStep(STEP);
    },
    forecast,
    version: () => version,
  };
}
