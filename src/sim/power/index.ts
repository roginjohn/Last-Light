import * as v from 'valibot';
import type { Content } from '../../content';
import type { Structure } from '../../content/schemas';
import { addGroundField, getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { setPowerHandle } from './handle';
import { gridOf } from '../grid/hook';

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook poured fuel into a generator (`fuel` after it, units). */
    'power/refuelled': { wall: number; fuel: number };
    /** A running generator's tank ran dry. */
    'power/dry': { wall: number };
    /** The lights lit changed (on at nightfall, off at dawn, or the power gave out). */
    'power/lights': { lit: number; total: number };
  }
}

/** What the HUD shows (B23, mockup 14). */
interface PowerSummary {
  /** Generators that stand, their fuel as a share of the tank (the first one's, or the lowest), and seconds left at tonight's burn (Infinity when idle). */
  generators: number;
  fuel: number;
  fuelSeconds: number;
  running: boolean;
  /** Batteries that stand and their charge, as a share of their capacity together. */
  batteries: number;
  charge: number;
  /** Lights standing and lit. */
  lights: number;
  lit: number;
  /** Watts drawn and watts available now. */
  demand: number;
  supply: number;
}

export interface Power {
  /** Wired groups of pieces (wall ids), rebuilt when the base changes. */
  networks(): readonly (readonly number[])[];
  /** The cables to draw: pairs of wall ids, a spanning tree of each network. */
  cables(): readonly (readonly [number, number])[];
  /** Whether a light is lit now. */
  lit(wall: number): boolean;
  /** A generator's fuel (units) and a battery's charge (joules). */
  fuel(wall: number): number;
  charge(wall: number): number;
  summary(): PowerSummary;
  /** The generator Rook could refuel from (x, z): in reach, not full, with fuel to pour; or −1. */
  refuelableAt(x: number, z: number): number;
  /** The generator Rook would refuel now (interact), or −1; and the pour's progress 0..1. */
  refuelTarget(): number;
  refuelProgress(): number;
  /** Bumps when the networks, cables or lit lights change (views rebuild then). */
  version(): number;
}

interface Node {
  wall: number;
  s: Structure;
  x: number;
  z: number;
}

const piece = (s: Structure) => s.kind === 'power' || s.kind === 'light';

/**
 * Power (B23, GAME_PLAN §8.1): generators, solar panels and battery banks, wired automatically to
 * every piece within `cableRange` (a network). Each network balances itself every tick: lights draw
 * only in the phases they're on; solar comes first, then the generators (which start when solar
 * can't cover the load, burn fuel and are heard), then the batteries. Spare power charges the
 * batteries. When there isn't enough, lights go dark in reverse build order. Lit lights light the
 * ground (a field in the senses): Rook is seen there and zombies are slowed. Rook refuels a
 * generator by holding interact beside it with fuel on him or in the stash.
 */
export function registerPower(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory, player: PlayerHandle): Power {
  const rules = content.balance.power;
  const W = base.walls;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const fuel = new Map<number, number>();
  const charge = new Map<number, number>();
  let nets: Node[][] = [];
  let cableList: [number, number][] = [];
  let dirty = true;
  let version = 0;
  const lit = new Set<number>();
  /** Lit lights as discs (x, z, r²), for the ground field. */
  let discs: { x: number; z: number; r2: number }[] = [];
  const running = new Set<number>();
  let demand = 0,
    supply = 0,
    burnRate = 0,
    nextNoise = 0,
    refuelling = -1,
    poured = 0;

  sim.events.on('base/changed', () => (dirty = true));
  sim.events.on('base/wallBroken', () => (dirty = true));
  sim.events.on('base/wallRebuilt', () => (dirty = true));

  const nodes = (): Node[] => {
    const out: Node[] = [];
    for (let i = 0; i < W.box.length; i++) {
      if (!W.exists[i] || !W.active[i] || !content.structures.has(W.structure[i]!)) continue;
      const s = content.structures.get(W.structure[i]!);
      if (piece(s)) out.push({ wall: i, s, x: W.box[i]!.x, z: W.box[i]!.z });
    }
    return out;
  };
  /** Groups wired pieces (within cable range of each other) and keeps one cable per joining pair. */
  const rebuild = () => {
    const all = nodes();
    const seen = new Set<number>();
    nets = [];
    cableList = [];
    for (const start of all) {
      if (seen.has(start.wall)) continue;
      seen.add(start.wall);
      const net = [start];
      for (let k = 0; k < net.length; k++) {
        const a = net[k]!;
        for (const b of all) {
          if (seen.has(b.wall) || Math.hypot(a.x - b.x, a.z - b.z) > rules.cableRange) continue;
          seen.add(b.wall);
          net.push(b);
          cableList.push([a.wall, b.wall]);
        }
      }
      nets.push(net);
    }
    for (const n of all) {
      if (n.s.power?.role === 'generator' && !fuel.has(n.wall)) fuel.set(n.wall, 0);
      if (n.s.power?.role === 'battery' && !charge.has(n.wall)) charge.set(n.wall, 0);
    }
    dirty = false;
    version++;
  };

  /** Balances one network for `dt` seconds; returns the lights it lit. */
  const balance = (net: Node[], phase: ReturnType<typeof phaseNow>, dt: number, out: Node[]): void => {
    const on = rules.lightsOn.includes(phase);
    const lights = net.filter((n) => n.s.power?.role === 'load');
    const need = on ? lights.reduce((w, n) => w + n.s.power!.watts, 0) : 0;
    const sun = rules.sun[phase];
    const solar = net.filter((n) => n.s.power?.role === 'solar').reduce((w, n) => w + n.s.power!.watts * sun, 0);
    const gens = net.filter((n) => n.s.power?.role === 'generator' && (fuel.get(n.wall) ?? 0) > 0);
    const bats = net.filter((n) => n.s.power?.role === 'battery');
    // Home's zone on the grid (B46): the grid feeds every network there.
    let have = solar + (net[0] ? (gridOf(sim)?.feedAt(net[0].x, net[0].z) ?? 0) : 0);
    // Generators start when solar can't cover the load: each gives its full output (the spare charges batteries).
    for (const g of gens) {
      if (have >= need) break;
      const w = g.s.power!.watts;
      const share = Math.max(rules.idle, Math.min(1, (need - have) / w));
      const burn = rules.burn * share * dt;
      const left = Math.max(0, (fuel.get(g.wall) ?? 0) - burn);
      fuel.set(g.wall, left);
      burnRate += rules.burn * share;
      running.add(g.wall);
      have += w;
      if (left === 0) sim.events.emit('power/dry', { wall: g.wall });
    }
    have += discharge(bats, need - have, dt);
    recharge(bats, have - need, dt);
    demand += need;
    supply += have;
    // Lights in build order while the power lasts.
    let budget = have;
    for (const l of on ? lights : []) {
      if (budget + 1e-6 < l.s.power!.watts) break;
      budget -= l.s.power!.watts;
      out.push(l);
    }
  };

  /** Batteries give up to `want` watts (each up to its rate and charge); returns what they gave. */
  const discharge = (bats: Node[], want: number, dt: number): number => {
    let gave = 0;
    for (const b of bats) {
      if (want - gave <= 0) break;
      const c = charge.get(b.wall) ?? 0;
      const give = Math.min(b.s.power!.watts, want - gave, c / dt);
      charge.set(b.wall, c - give * dt);
      gave += give;
    }
    return gave;
  };
  /** Spare watts charge the batteries (each up to its rate and capacity). */
  const recharge = (bats: Node[], spare: number, dt: number): void => {
    for (const b of bats) {
      if (spare <= 0) break;
      const c = charge.get(b.wall) ?? 0,
        cap = b.s.power!.capacity ?? 0;
      const take = Math.min(b.s.power!.watts, spare, (cap - c) / dt);
      if (take <= 0) continue;
      charge.set(b.wall, c + take * dt);
      spare -= take;
    }
  };

  const phaseNow = () => getClock(sim)?.phase() ?? 'day';

  const nearGenerator = (x: number, z: number): number => {
    let best = -1,
      bestD = Infinity;
    for (const net of nets)
      for (const n of net) {
        if (n.s.power?.role !== 'generator') continue;
        const d = Math.hypot(n.x - x, n.z - z) - (n.s.depth ?? 1) / 2;
        if (d <= rules.reach && d < bestD) [best, bestD] = [n.wall, d];
      }
    return best;
  };
  /** Fuel, or what burns like it (B42: biodiesel), in the backpack and the stash at home. */
  const fuels = [rules.fuel, ...rules.also];
  const countOf = (item: string) => inventory.backpack.count(item) + (inventory.stashReachable() ? (inventory.stash?.count(item) ?? 0) : 0);
  const haveFuel = () => fuels.reduce((n, f) => n + countOf(f), 0);
  /** The generator Rook can refuel from (x, z): in reach, not full, and he has fuel. */
  const refuelable = (x: number, z: number): number => {
    const g = nearGenerator(x, z);
    return g >= 0 && (fuel.get(g) ?? 0) <= rules.tank - 1 && haveFuel() > 0 ? g : -1;
  };
  base.claim((x, z) => refuelable(x, z) >= 0);

  const refuel = (ctx: SimContext) => {
    const e = player.eid;
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
    const g =
      combat.isDead(e) || busy || !player.Player.interact[e] || base.repairable(T.x[e]!, T.z[e]!) >= 0 ? -1 : refuelable(T.x[e]!, T.z[e]!);
    if (g !== refuelling) poured = 0;
    refuelling = g;
    if (g < 0) return;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(W.box[g]!.x - T.x[e]!, W.box[g]!.z - T.z[e]!);
    poured += ctx.dt;
    if (poured < rules.pourTime) return;
    poured = 0;
    const f = fuels.find((x) => countOf(x) > 0) ?? rules.fuel;
    if (inventory.backpack.remove(f, 1) < 1) inventory.stash?.remove(f, 1);
    inventory.bump();
    const now = Math.min(rules.tank, (fuel.get(g) ?? 0) + 1);
    fuel.set(g, now);
    ctx.events.emit('power/refuelled', { wall: g, fuel: now });
  };

  sim.addSystem(
    'power',
    (ctx) => {
      if (dirty) rebuild();
      refuel(ctx);
      const phase = phaseNow();
      const before = [...lit].join(',');
      const out: Node[] = [];
      demand = supply = burnRate = 0;
      running.clear();
      for (const net of nets) balance(net, phase, ctx.dt, out);
      lit.clear();
      discs = [];
      for (const l of out) {
        lit.add(l.wall);
        const r = l.s.light?.radius ?? 0;
        discs.push({ x: l.x, z: l.z, r2: r * r });
      }
      if ([...lit].join(',') !== before) {
        version++;
        ctx.events.emit('power/lights', { lit: lit.size, total: nets.flat().filter((n) => n.s.kind === 'light').length });
      }
      const now = ctx.tick * ctx.dt;
      if (running.size > 0 && now >= nextNoise) {
        nextNoise = now + 1;
        for (const g of running) noise.emit(W.box[g]!.x, W.box[g]!.z, rules.noise, now, false);
      }
    },
    MOVEMENT_ORDER - 5,
  );

  const inLight = (x: number, z: number) => discs.some((d) => (x - d.x) ** 2 + (z - d.z) ** 2 <= d.r2);
  addGroundField(sim, { lit: inLight, slow: (x, z) => (inLight(x, z) ? rules.lightSlow : 1) });

  /** Lights that would light tonight: in a network with fuel or charge (the dusk forecast reads the rating). */
  const readyLights = () =>
    nets.reduce((n, net) => {
      const source = net.some((p) => (fuel.get(p.wall) ?? 0) > 0 || (charge.get(p.wall) ?? 0) > 0);
      return n + (source ? net.filter((p) => p.s.kind === 'light').length : 0);
    }, 0);
  base.addRating(() => readyLights() * rules.ratingPerLight);

  const summary = (): PowerSummary => {
    if (dirty) rebuild();
    const all = nets.flat();
    const gens = all.filter((n) => n.s.power?.role === 'generator');
    const bats = all.filter((n) => n.s.power?.role === 'battery');
    const tank = gens.reduce((f, g) => f + (fuel.get(g.wall) ?? 0), 0);
    const cap = bats.reduce((c, b) => c + (b.s.power!.capacity ?? 0), 0);
    return {
      generators: gens.length,
      fuel: gens.length ? Math.min(...gens.map((g) => (fuel.get(g.wall) ?? 0) / rules.tank)) : 0,
      fuelSeconds: burnRate > 0 ? tank / burnRate : Infinity,
      running: running.size > 0,
      batteries: bats.length,
      charge: cap > 0 ? bats.reduce((c, b) => c + (charge.get(b.wall) ?? 0), 0) / cap : 0,
      lights: all.filter((n) => n.s.kind === 'light').length,
      lit: lit.size,
      demand,
      supply,
    };
  };

  // Saves (B23): fuel and charge by piece.
  persist(sim, {
    key: 'power',
    schema: v.array(v.object({ wall: S.int, fuel: v.optional(S.num), charge: v.optional(S.num) })),
    save: () => [...[...fuel].map(([wall, f]) => ({ wall, fuel: f })), ...[...charge].map(([wall, c]) => ({ wall, charge: c }))],
    load: (list) => {
      fuel.clear();
      charge.clear();
      for (const p of list) {
        if (p.fuel !== undefined) fuel.set(p.wall, Math.min(rules.tank, Math.max(0, p.fuel)));
        if (p.charge !== undefined) charge.set(p.wall, Math.max(0, p.charge));
      }
      dirty = true;
    },
  });

  setPowerHandle(sim, { lit: (wall) => lit.has(wall), running: (wall) => running.has(wall) });
  return {
    networks: () => {
      if (dirty) rebuild();
      return nets.map((n) => n.map((p) => p.wall));
    },
    cables: () => cableList,
    lit: (w) => lit.has(w),
    fuel: (w) => fuel.get(w) ?? 0,
    charge: (w) => charge.get(w) ?? 0,
    summary,
    refuelableAt: refuelable,
    refuelTarget: () => refuelling,
    refuelProgress: () => (refuelling >= 0 ? poured / rules.pourTime : 0),
    version: () => version,
  };
}
