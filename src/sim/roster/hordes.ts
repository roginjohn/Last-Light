import { entityExists } from 'bitecs';
import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import { WorldMap } from '../../world';
import { getNoise, type SensedPoint } from '../ai/senses';
import { getCombat } from '../combat';
import type { Simulation, SimContext } from '../simulation';
import { getClock } from '../time';
import type { Zombies } from '../zombies';

declare module '../../core/events' {
  interface GameEventMap {
    /** A roaming horde (B45) was spotted (it's on the map now), came close (`near`: it has bodies), or was wiped out. */
    'roster/horde': { id: number; what: 'spotted' | 'near' | 'wiped'; size: number };
  }
}

/** Seconds between horde steps. */
const STEP = 0.5;
/** Metres around its centre a horde's zombies appear in, and wander within. */
const SPREAD = 7;

interface Horde {
  id: number;
  x: number;
  z: number;
  /** Zombies in it (alive members while it has bodies). */
  size: number;
  spotted: boolean;
  /** Where it drifts when it hears nothing. */
  wx: number;
  wz: number;
  /** The day it was wiped out (it re-forms `reform` days later), or 0. */
  gone: number;
  /** Its zombies while Rook is near; empty while it's a dot on the map. */
  members: number[];
}

export interface Hordes {
  list(): readonly Horde[];
  /** Saved form: [x, z, size, spotted, gone] per horde. */
  save(): [number, number, number, boolean, number][];
  load(rows: readonly (readonly [number, number, number, boolean, number])[]): void;
}

/**
 * Roaming hordes (B45, GAME_PLAN §7, mockup 10 "Hordes roam the map"): a few crowds that drift across
 * the map as dots, toward any noise they hear (a Screamer's shriek carries 100 m) or else between
 * seeded waypoints, never into deep water or near home. Within `near` metres of Rook a horde takes
 * bodies (walkers with some runners and Crawlers); past `far` it's a dot again, with whoever's left.
 * Once Rook spots one it shows on the map. A horde wiped out re-forms days later, far away.
 * (B47's Horde Tides grow these into steerable tides.)
 */
export function registerHordes(sim: Simulation, content: Content, zombies: Zombies, rook: number, home: { x: number; z: number }): Hordes {
  const rules = content.balance.roster!.hordes;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const memory = content.balance.ai.memory;
  const def = content.maps.get(content.balance.world.map);
  const map = new WorldMap(def);
  const b = map.bounds;
  const rng = new Rng(`${def.seed}/hordes`);
  const { Transform: T } = sim.c;
  const out = { x: 0, z: 0 };
  const heard: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
  let wait = 0;

  const land = (x: number, z: number) =>
    x > b.minX + 4 && x < b.maxX - 4 && z > b.minZ + 4 && z < b.maxZ - 4 && !(sim.water && sim.water.depth(x, z) >= sim.water.wade);
  const open = (x: number, z: number) => land(x, z) && !sim.collision.resolve(x, z, 0.6, out, true);
  /** A seeded spot on land at least `minFromHome` out and `away` metres from Rook. */
  const spot = (away: number): { x: number; z: number } => {
    const rx = T.x[rook] ?? home.x,
      rz = T.z[rook] ?? home.z;
    for (let i = 0; i < 200; i++) {
      const x = rng.range(b.minX, b.maxX),
        z = rng.range(b.minZ, b.maxZ);
      if (land(x, z) && Math.hypot(x - home.x, z - home.z) >= rules.minFromHome && Math.hypot(x - rx, z - rz) >= away) return { x, z };
    }
    return { x: b.maxX - 10, z: b.maxZ - 10 };
  };
  const rewaypoint = (h: Horde) => {
    const w = spot(0);
    h.wx = w.x;
    h.wz = w.z;
  };
  const form = (h: Horde, away: number) => {
    const p = spot(away),
      w = spot(0);
    Object.assign(h, {
      x: p.x,
      z: p.z,
      wx: w.x,
      wz: w.z,
      size: rng.int(rules.size[0], rules.size[1]),
      spotted: false,
      gone: 0,
      members: [],
    });
  };
  const hordes: Horde[] = Array.from({ length: rules.count }, (_, id) => {
    const h: Horde = { id, x: 0, z: 0, size: 0, spotted: false, wx: 0, wz: 0, gone: 0, members: [] };
    form(h, 0);
    return h;
  });

  /** Rook is near: the horde's zombies appear round its centre, out of the way of walls and water. */
  const body = (ctx: SimContext, h: Horde) => {
    for (let i = 0, tries = 0; i < h.size && tries < h.size * 12; tries++) {
      const a = rng.range(-Math.PI, Math.PI),
        r = Math.sqrt(rng.next()) * SPREAD;
      const x = h.x + Math.sin(a) * r,
        z = h.z + Math.cos(a) * r;
      if (!open(x, z)) continue;
      const roll = rng.next();
      const kind = roll < rules.runners ? 'runner' : roll < rules.runners + rules.crawlers ? 'crawler' : 'walker';
      h.members.push(zombies.spawn(kind, x, z, SPREAD));
      i++;
    }
    h.size = h.members.length;
    ctx.events.emit('roster/horde', { id: h.id, what: 'near', size: h.size });
  };
  /** Rook left: whoever's still standing goes back to being a dot. */
  const unbody = (h: Horde) => {
    for (const e of h.members) sim.despawn(e);
    h.members.length = 0;
  };
  /** A horde with bodies: its centre follows them; the dead leave it. */
  const follow = (ctx: SimContext, h: Horde, day: number) => {
    h.members = h.members.filter((e) => entityExists(sim.world, e) && !combat.isDead(e));
    h.size = h.members.length;
    if (h.size === 0) {
      h.gone = day;
      ctx.events.emit('roster/horde', { id: h.id, what: 'wiped', size: 0 });
      return;
    }
    let sx = 0,
      sz = 0;
    for (const e of h.members) {
      sx += T.x[e]!;
      sz += T.z[e]!;
    }
    [h.x, h.z] = [sx / h.size, sz / h.size];
  };
  /** A dot drifts toward what it hears, else toward its waypoint; never into deep water or near home. */
  const drift = (h: Horde, now: number) => {
    const loud = noise.heard(h.x, h.z, rules.hear, now, memory, heard);
    if (!loud && Math.hypot(h.wx - h.x, h.wz - h.z) < 5) rewaypoint(h);
    const tx = loud ? heard.x : h.wx,
      tz = loud ? heard.z : h.wz;
    const d = Math.hypot(tx - h.x, tz - h.z);
    if (d < 1) return;
    const k = Math.min(1, (rules.speed * STEP) / d);
    let x = h.x + (tx - h.x) * k,
      z = h.z + (tz - h.z) * k;
    const fromHome = Math.hypot(x - home.x, z - home.z);
    if (fromHome < rules.keepOut)
      [x, z] = [home.x + ((x - home.x) / fromHome) * rules.keepOut, home.z + ((z - home.z) / fromHome) * rules.keepOut];
    if (!land(x, z)) return rewaypoint(h);
    [h.x, h.z] = [x, z];
  };

  sim.addSystem('roster/hordes', (ctx) => {
    if ((wait -= ctx.dt) > 0) return;
    wait = STEP;
    const now = ctx.tick * ctx.dt;
    const day = getClock(sim)?.day() ?? 1;
    const rx = T.x[rook]!,
      rz = T.z[rook]!;
    for (const h of hordes) {
      if (h.size === 0) {
        if (h.gone > 0 && day - h.gone >= rules.reform) form(h, rules.far * 2);
        continue;
      }
      if (h.members.length) follow(ctx, h, day);
      else drift(h, now);
      if (h.size === 0) continue;
      const d = Math.hypot(h.x - rx, h.z - rz);
      if (!h.spotted && d <= rules.spot) {
        h.spotted = true;
        ctx.events.emit('roster/horde', { id: h.id, what: 'spotted', size: h.size });
      }
      if (!h.members.length && d <= rules.near && !combat.isDead(rook)) body(ctx, h);
      else if (h.members.length && d > rules.far) unbody(h);
    }
  });

  return {
    list: () => hordes,
    save: () => hordes.map((h) => [Math.round(h.x * 10) / 10, Math.round(h.z * 10) / 10, h.size, h.spotted, h.gone]),
    load: (rows) => {
      rows.forEach((r, i) => {
        const h = hordes[i];
        if (!h) return;
        unbody(h);
        [h.x, h.z, h.size, h.spotted, h.gone] = [r[0], r[1], Math.max(0, Math.round(r[2])), r[3], r[4]];
      });
    },
  };
}
