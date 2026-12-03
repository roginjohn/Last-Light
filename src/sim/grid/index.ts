import * as v from 'valibot';
import { Rng } from '../../core/rng';
import type { Content } from '../../content';
import { EQUIP_SLOTS } from '../../content/slots';
import { addGroundField, getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { getOutposts } from '../outposts/handle';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { weatherOn } from '../radio/roll';
import { getScavenge } from '../scavenge';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { poweredNodes } from './graph';
import { setGridHook, type GridOutage } from './hook';
import { gridLamps, LampGrid, type Lamp } from './lamps';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): repairs that substation or line for nothing ('all': everything). */
    'grid/debugFix': { id: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook repaired a substation or a line (B46). */
    'grid/repaired': { id: string; kind: 'substation' | 'line'; name: string };
    /** A zone lit up or went dark (B46). */
    'grid/zone': { zone: string; name: string; lit: boolean };
    /** An outage (B46): a storm brought a line down, or Brutes wrecked a substation. */
    'grid/outage': { cause: 'storm' | 'brute'; id: string; name: string };
    /** A service gave Rook something (`got`), or couldn't: the zone is dark, or it's empty until dawn. */
    'grid/service': { id: string; kind: 'pump' | 'freezer' | 'charger'; got: number; why: 'dark' | 'empty' | null };
    /** A zombie hit an outpost's electric fence (B46). */
    'grid/shock': { eid: number; x: number; z: number };
  }
}

type Rules = NonNullable<Content['balance']['grid']>;
type Service = Rules['services'][number];
/** Something Rook can hold E at: a broken substation, a downed line's fault, or a service. */
type GridTarget =
  | { kind: 'substation' | 'line'; id: string; name: string; x: number; z: number }
  | { kind: 'service'; id: string; name: string; x: number; z: number; service: Service };

export interface Grid {
  substations(): readonly { id: string; name: string; x: number; z: number; up: boolean; lit: boolean }[];
  lines(): readonly { id: string; name: string; up: boolean; live: boolean; fault: { x: number; z: number } }[];
  zones(): readonly { id: string; name: string; lit: boolean }[];
  lit(zone: string): boolean;
  /** The lit zone holding (x, z), or null. */
  zoneAt(x: number, z: number): string | null;
  lamps(): readonly Lamp[];
  /** Lamps in lit zones (they shine while `lampsOn()`). */
  litLamps(): readonly Lamp[];
  /** Whether streetlights shine now (dusk and night). */
  lampsOn(): boolean;
  stock(service: string): number;
  /** What holding E at (x, z) would work on, and why it can't now. */
  near(x: number, z: number): GridTarget | null;
  why(x: number, z: number): 'cost' | 'dark' | 'empty' | null;
  /** 0..1 of the current hold. */
  progress(): number;
  version(): number;
}

const TOOL = EQUIP_SLOTS.indexOf('tool');

/**
 * Rekindle the Grid (B46, GAME_PLAN §15.1, mockup 29). Rook, a lineman, repairs substations and the
 * lines between them (hold E with the parts; it's loud). The grid is a graph (`graph.ts`): a zone is
 * lit while repaired lines run to it from a repaired source. A lit zone gives:
 * - **streetlights** at dusk and night: zombies under a lamp are seen and slowed (a ground field);
 * - **services**: a gas pump's fuel, a freezer's food, a charger's batteries (refilled each dawn while lit);
 * - Rook's flashlight charges; a claimed outpost there gets an electric fence; home's zone feeds the base's power;
 * - and, the trade-off, more zombies by day (it hums and glows).
 * Outages come on the morning radio: after a stormy day a line may be down; from a late night on,
 * Brutes may wreck a substation. Both have to be repaired again.
 */
export function registerGrid(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory, player: PlayerHandle): Grid | null {
  const rules = content.balance.grid;
  if (!rules) return null;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const graph = {
    sources: rules.substations.filter((s) => s.source).map((s) => s.id),
    substations: rules.substations.map((s) => s.id),
    lines: rules.lines,
  };
  const fixed = new Set<string>(),
    up = new Set<string>(),
    stock = new Map<string, number>();
  const lamps = gridLamps(content, rules.zones);
  let powered = new Set<string>(),
    litLamps: Lamp[] = [],
    lampGrid = new LampGrid([], rules.lamps.radius),
    held = 0,
    holding: string | null = null,
    settled = 0,
    version = 0;
  const outages = new Map<number, GridOutage | null>();
  const shocks: number[] = [];
  const name = (id: string) => rules.substations.find((s) => s.id === id)?.name ?? rules.zones.find((z) => z.id === id)?.name ?? id;
  const lineName = (l: Rules['lines'][number]) => `${name(l.from)} – ${name(l.to)}`;
  const zoneHolding = (x: number, z: number) =>
    rules.zones.find((zn) => x >= zn.area[0] && x <= zn.area[2] && z >= zn.area[1] && z <= zn.area[3]) ?? null;

  /** Recomputes what's lit; zones that changed are announced. */
  const relight = (events = sim.events) => {
    const next = poweredNodes(graph, fixed, up);
    for (const zn of rules.zones)
      if (next.has(zn.id) !== powered.has(zn.id)) events.emit('grid/zone', { zone: zn.id, name: zn.name, lit: next.has(zn.id) });
    // A zone lit for the first time has its services full (they've waited out there).
    for (const s of rules.services) if (next.has(s.zone) && !stock.has(s.id)) stock.set(s.id, s.stock);
    powered = next;
    litLamps = lamps.filter((l) => powered.has(l.zone));
    lampGrid = new LampGrid(litLamps, rules.lamps.radius);
    version++;
  };
  const lampsOn = () => {
    const p = getClock(sim)?.phase();
    return !!p && rules.lamps.phases.includes(p);
  };
  addGroundField(sim, {
    lit: (x, z) => lampsOn() && lampGrid.near(x, z),
    slow: (x, z) => (lampsOn() && lampGrid.near(x, z) ? rules.lamps.slow : 1),
  });

  // What Rook can work on: broken substations, downed lines' faults, services.
  const targets = (): GridTarget[] => [
    ...rules.substations
      .filter((s) => !fixed.has(s.id))
      .map((s) => ({ kind: 'substation' as const, id: s.id, name: s.name, x: s.x, z: s.z })),
    ...rules.lines.filter((l) => !up.has(l.id)).map((l) => ({ kind: 'line' as const, id: l.id, name: lineName(l), ...l.fault })),
    ...rules.services.map((s) => ({ kind: 'service' as const, id: s.id, name: name(s.zone), x: s.x, z: s.z, service: s })),
  ];
  const near = (x: number, z: number): GridTarget | null => {
    let best: GridTarget | null = null,
      d = rules.reach;
    for (const t of targets()) {
      const dt = Math.hypot(t.x - x, t.z - z);
      if (dt <= d) [best, d] = [t, dt];
    }
    return best;
  };
  const costOf = (t: GridTarget) => (t.kind === 'service' ? [] : rules.repair[t.kind].cost);
  const why = (x: number, z: number) => {
    const t = near(x, z);
    if (!t) return null;
    if (t.kind === 'service') return !powered.has(t.service.zone) ? 'dark' : (stock.get(t.id) ?? 0) <= 0 ? 'empty' : null;
    return costOf(t).every((c) => inventory.backpack.count(c.item) >= c.count) ? null : 'cost';
  };
  base.claim((x, z) => near(x, z) !== null);

  const fix = (ctx: SimContext | null, kind: 'substation' | 'line', id: string) => {
    (kind === 'substation' ? fixed : up).add(id);
    const l = rules.lines.find((x) => x.id === id);
    (ctx?.events ?? sim.events).emit('grid/repaired', { id, kind, name: l ? lineName(l) : name(id) });
    relight(ctx?.events ?? sim.events);
  };
  /** A completed hold: a repair (parts spent) or a service's gift. */
  const finish = (ctx: SimContext, t: GridTarget) => {
    if (t.kind !== 'service') {
      for (const c of costOf(t)) inventory.backpack.remove(c.item, c.count);
      inventory.bump();
      return fix(ctx, t.kind, t.id);
    }
    const s = t.service;
    const give = Math.min(s.per, stock.get(s.id) ?? 0);
    const rest = inventory.give(s.item, give);
    stock.set(s.id, (stock.get(s.id) ?? 0) - (give - rest));
    inventory.bump();
    version++;
    ctx.events.emit('grid/service', { id: s.id, kind: s.kind, got: give - rest, why: null });
  };

  /** What Rook is holding E at now, if anything: not mid-dodge, attack or sprint, seated or dead, and not where wall repair or a search takes E. */
  const pressedAt = (x: number, z: number): GridTarget | null => {
    if (!player.Player.interact[e] || combat.isDead(e) || player.Player.seated[e]) return null;
    const st = player.Player.state[e];
    if (st === PlayerState.Dodge || st === PlayerState.Attack || st === PlayerState.Sprint) return null;
    if (base.repairable(x, z) >= 0 || (getScavenge(sim)?.target() ?? -1) >= 0) return null;
    return near(x, z);
  };
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const t = pressedAt(x, z);
    if (!t) return void ((held = 0), (holding = null));
    const no = why(x, z);
    if (no) {
      // A service that can't give says why once per press; a repair without parts waits quietly (the prompt says).
      if (t.kind === 'service' && holding !== t.id)
        ctx.events.emit('grid/service', { id: t.id, kind: t.service.kind, got: 0, why: no === 'cost' ? null : no });
      holding = t.id;
      return void (held = 0);
    }
    if (holding !== t.id) [held, holding] = [0, t.id];
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(t.x - x, t.z - z);
    const hold = t.kind === 'service' ? t.service.hold : rules.repair[t.kind].hold;
    if (held === 0 && t.kind !== 'service') noise.emit(t.x, t.z, rules.repair[t.kind].noise, sim.tick * ctx.dt, true);
    held += ctx.dt;
    if (held < hold) return;
    held = 0;
    finish(ctx, t);
  };

  /** In a lit zone Rook's flashlight charges. */
  const charge = (dt: number) => {
    const s = inventory.equipment.slots[TOOL];
    const full = s && content.items.has(s.item) ? (content.items.get(s.item).charge ?? 0) : 0;
    if (!s || full <= 0 || s.durability >= full) return;
    const zn = zoneHolding(T.x[e] ?? 0, T.z[e] ?? 0);
    if (zn && powered.has(zn.id)) s.durability = Math.min(full, s.durability + full * rules.charge * dt);
  };

  // The electric fence: a zombie striking a claimed outpost's wall in a lit zone is shocked.
  sim.events.on('ai/wallHit', (h) => {
    const b = base.walls.box[h.wall];
    if (!b) return;
    const { x, z } = b;
    const zn = zoneHolding(x, z);
    if (zn && powered.has(zn.id) && getOutposts(sim)?.areaAt(x, z)) shocks.push(h.eid);
  });
  const shock = (ctx: SimContext) => {
    for (const z of shocks.splice(0)) {
      if (combat.isDead(z)) continue;
      combat.hurt(ctx, z, rules.fence.damage, 'trap');
      combat.Stagger.time[z] = Math.max(combat.Stagger.time[z] ?? 0, rules.fence.stagger);
      ctx.events.emit('grid/shock', { eid: z, x: T.x[z] ?? 0, z: T.z[z] ?? 0 });
    }
  };

  /**
   * The morning of `day` (once): after a stormy day a repaired line may be down; from night
   * `brute.from`, Brutes may have wrecked a repaired substation. Seeded by the world and the day.
   */
  const settle = (day: number): GridOutage | null => {
    if (outages.has(day)) return outages.get(day) ?? null;
    let out: GridOutage | null = null;
    if (day > settled) {
      settled = day;
      const rng = new Rng(`${sim.seed}|grid|${day}`);
      const radio = content.balance.radio;
      const stormy = day > 1 && rules.outages.storm.weather.includes(weatherOn(radio, sim.seed, day - 1).id);
      const lines = rules.lines.filter((l) => up.has(l.id));
      const subs = rules.substations.filter((s) => fixed.has(s.id));
      const roll = rng.next();
      if (stormy && lines.length && roll < rules.outages.storm.chance) {
        const l = rng.pick(lines);
        up.delete(l.id);
        out = { cause: 'storm', name: lineName(l) };
        sim.events.emit('grid/outage', { cause: 'storm', id: l.id, name: out.name });
      } else if (day - 1 >= rules.outages.brute.from && subs.length && rng.next() < rules.outages.brute.chance) {
        const s = rng.pick(subs);
        fixed.delete(s.id);
        out = { cause: 'brute', name: s.name };
        sim.events.emit('grid/outage', { cause: 'brute', id: s.id, name: s.name });
      }
      if (out) relight();
    }
    outages.set(day, out);
    return out;
  };
  sim.events.on('time/phase', (ev) => {
    if (ev.phase !== 'dawn') return;
    settle(ev.day);
    for (const s of rules.services) if (powered.has(s.zone)) stock.set(s.id, s.stock);
    version++;
  });

  sim.addSystem(
    'grid',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type !== 'grid/debugFix') continue;
        const all = c.payload.id === 'all';
        for (const s of rules.substations) if ((all || s.id === c.payload.id) && !fixed.has(s.id)) fix(ctx, 'substation', s.id);
        for (const l of rules.lines) if ((all || l.id === c.payload.id) && !up.has(l.id)) fix(ctx, 'line', l.id);
      }
      work(ctx);
      charge(ctx.dt);
      shock(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'grid',
    schema: v.object({
      substations: v.array(v.string()),
      lines: v.array(v.string()),
      stock: v.array(v.tuple([v.string(), S.num])),
      settled: S.num,
    }),
    save: () => ({ substations: [...fixed], lines: [...up], stock: [...stock], settled }),
    load: (d) => {
      fixed.clear();
      up.clear();
      stock.clear();
      for (const id of d.substations) if (rules.substations.some((s) => s.id === id)) fixed.add(id);
      for (const id of d.lines) if (rules.lines.some((l) => l.id === id)) up.add(id);
      for (const [id, n] of d.stock) if (rules.services.some((s) => s.id === id)) stock.set(id, n);
      settled = d.settled;
      outages.clear();
      relight();
    },
  });

  const lineLive = (l: Rules['lines'][number]) => up.has(l.id) && powered.has(l.from) && powered.has(l.to);
  setGridHook(sim, {
    feedAt: (x, z) => {
      const zn = zoneHolding(x, z);
      return zn?.home && powered.has(zn.id) ? rules.feed : 0;
    },
    drawAt: (x, z) => {
      const zn = zoneHolding(x, z);
      return zn && powered.has(zn.id) ? rules.draw : 1;
    },
    outage: settle,
    map: () => {
      const at = (id: string) => {
        const s = rules.substations.find((x) => x.id === id);
        if (s) return { x: s.x, z: s.z };
        const a = rules.zones.find((x) => x.id === id)!.area;
        return { x: (a[0] + a[2]) / 2, z: (a[1] + a[3]) / 2 };
      };
      return {
        substations: rules.substations.map((s) => ({ x: s.x, z: s.z, up: fixed.has(s.id) })),
        lines: rules.lines.map((l) => ({ points: [at(l.from), l.fault, at(l.to)], up: up.has(l.id), live: lineLive(l) })),
        zones: rules.zones.map((zn) => ({ area: zn.area, lit: powered.has(zn.id) })),
        lamps: litLamps.map((l) => ({ x: l.x, z: l.z })),
      };
    },
    version: () => version,
  });
  relight();

  return {
    substations: () =>
      rules.substations.map((s) => ({ id: s.id, name: s.name, x: s.x, z: s.z, up: fixed.has(s.id), lit: powered.has(s.id) })),
    lines: () => rules.lines.map((l) => ({ id: l.id, name: lineName(l), up: up.has(l.id), live: lineLive(l), fault: l.fault })),
    zones: () => rules.zones.map((zn) => ({ id: zn.id, name: zn.name, lit: powered.has(zn.id) })),
    lit: (zone) => powered.has(zone),
    zoneAt: (x, z) => {
      const zn = zoneHolding(x, z);
      return zn && powered.has(zn.id) ? zn.id : null;
    },
    lamps: () => lamps,
    litLamps: () => litLamps,
    lampsOn,
    stock: (id) => stock.get(id) ?? 0,
    near,
    why,
    progress: () => {
      const t = holding ? targets().find((x) => x.id === holding) : undefined;
      if (!t) return 0;
      return Math.min(1, held / (t.kind === 'service' ? t.service.hold : rules.repair[t.kind].hold));
    },
    version: () => version,
  };
}
