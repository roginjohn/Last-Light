import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerNight } from '../../src/sim/director';
import { registerGrid } from '../../src/sim/grid';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerTides } from '../../src/sim/tides';
import { nearestNode, pathTo, walk } from '../../src/sim/tides/graph';
import { tidesOf } from '../../src/sim/tides/hook';
import { registerWater } from '../../src/sim/water';
import { WorldMap, worldSites } from '../../src/world';
import { waterOf } from '../../src/world/water';

const R = CONTENT.balance.tides!;
const HOME = { x: 30, z: 0 };
/** North of the Alder River (it runs west to east near z −46). */
const NORTH = { x: -40, z: -160 };
const DAY = (() => {
  const t = CONTENT.balance.time;
  return t.day + t.dusk + t.night + t.dawn;
})();

/** Rook at home with the clock, the water, the night director, the inventory and the tides (day 3). */
function game(opts: { grid?: boolean; seed?: number } = {}) {
  const sim = new Simulation(opts.seed ?? 7);
  const map = new WorldMap(CONTENT.maps.get(CONTENT.balance.world.map));
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, HOME);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const night = registerNight(sim, CONTENT, 'first-night');
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const grid = opts.grid ? registerGrid(sim, CONTENT, base, inv, p) : null;
  const tides = registerTides(sim, CONTENT, inv, p, base)!;
  clock.jumpTo('day', undefined, 3);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const at = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const hold = (s: number) => {
    interact = true;
    seconds(s);
    interact = false;
    step();
  };
  /** Uses the first stack of `item` in the backpack, as the inventory's Use does. */
  const use = (item: string) => {
    const slot = inv.backpack.slots.findIndex((s) => s?.item === item);
    sim.events.emit('inventory/use', { item, from: 'backpack', slot });
  };
  /** The first tide at (x, z), `size` strong, heading home (or anywhere). */
  const place = (x: number, z: number, size = 140, goal: 'home' | 'wander' = 'home') => {
    sim.commands.push('tides/debugPlace', { x, z, size, goal });
    step();
    return tides.list()[0]!;
  };
  const events: { type: string; data: unknown }[] = [];
  for (const k of ['tides/turned', 'tides/home', 'tides/bridge', 'tides/lure', 'tides/near', 'tides/lookout'] as const)
    sim.events.on(k, (data) => events.push({ type: k, data }));
  return { sim, map, p, clock, base, night, inv, grid, tides, step, seconds, at, hold, use, place, events };
}
const far = (t: { x: number; z: number }) => Math.hypot(t.x - HOME.x, t.z - HOME.z);

describe('the tide graph (B47): tides keep to dry ground and cross the river only at bridges', () => {
  const g = game().tides.graph();
  const map = new WorldMap(CONTENT.maps.get(CONTENT.balance.world.map));
  const depth = (x: number, z: number) => map.water.depthAt(x, z, map.heightAt); // no piers

  it('no edge but a bridge crosses water a tide could not walk', () => {
    let checked = 0;
    for (const e of g.edges) {
      if (e.bridge) continue;
      const a = g.nodes[e.a]!,
        b = g.nodes[e.b]!;
      for (let k = 0; k <= 40; k++) {
        const x = a.x + ((b.x - a.x) * k) / 40,
          z = a.z + ((b.z - a.z) * k) / 40;
        expect(depth(x, z), `edge ${e.a}–${e.b} at ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(R.graph.maxDepth);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('north of the river joins home only over the bridges: blow both and the north is cut off', () => {
    const home = nearestNode(g, HOME.x, HOME.z),
      north = nearestNode(g, NORTH.x, NORTH.z);
    const route = pathTo(g, north, home, new Set())!;
    expect(route.some((i) => g.nodes[i]!.bridge)).toBe(true);
    expect(pathTo(g, north, home, new Set(['route-9-bridge']))!.some((i) => g.nodes[i]!.bridge === 'mill-bridge')).toBe(true);
    expect(pathTo(g, north, home, new Set(R.bridges.map((b) => b.id)))).toBeNull();
    const { cost } = walk(g, home, new Set(R.bridges.map((b) => b.id)));
    expect(g.nodes.filter((n, i) => n.z < -60 && cost[i]! < Infinity)).toEqual([]);
  });
});

describe('tides walk (B47): about two tiles a day, toward home over a bridge', () => {
  it('a tide from the north comes home over a bridge and camps there', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    expect(t.goal?.kind).toBe('home');
    expect(t.path.some((i) => s.tides.graph().nodes[i]!.bridge)).toBe(true);
    let walked = 0;
    for (let i = 0; i < 81; i++) {
      const [x, z] = [t.x, t.z];
      s.tides.advance(DAY / 81);
      walked += Math.hypot(t.x - x, t.z - z);
    }
    expect(walked).toBeGreaterThan(R.tilesPerDay * 48 * 0.95); // two tiles a day
    expect(walked).toBeLessThan(R.tilesPerDay * 48 * 1.05);
    for (let d = 0; d < 10 && !t.camped; d++) s.tides.advance(DAY);
    expect(t.camped).toBe(true);
    expect(far(t)).toBeLessThanOrEqual(R.home.reach);
    expect(s.events.some((e) => e.type === 'tides/home')).toBe(true);
  });

  it("can't cross deep water: with both bridges blown it waits on the far bank", () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    for (const b of R.bridges) {
      s.inv.give(R.charge.item, 1);
      const br = s.tides.bridges().find((x) => x.id === b.id)!;
      s.at(br.x + (br.axis === 'z' ? 4 : 0), br.z - br.len / 2 - 4);
      s.use(R.charge.item);
      s.seconds(R.charge.fuse + 1);
      expect(s.tides.blown(b.id)).toBe(true);
    }
    const trail: string[] = [];
    for (let d = 0; d < 8; d++) {
      s.tides.advance(DAY);
      trail.push(`${t.x.toFixed(0)},${t.z.toFixed(0)} ${t.goal?.kind} ${t.camped}`);
    }
    expect(t.camped, trail.join(' | ')).toBe(false);
    expect(t.z).toBeLessThan(-50); // still north of the river
    expect(t.size).toBeGreaterThan(0);
  });
});

describe('steering (B47): a tide can be steered away from home', () => {
  it('a firework turns a homeward tide, and it walks to it instead of home', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    s.tides.advance(DAY / 2);
    // Rook sets off a firework well north-west of the tide, away from home.
    s.inv.give('firework', 1);
    const lure = { x: t.x - 120, z: t.z - 60 };
    s.at(lure.x, lure.z);
    s.use('firework');
    s.seconds(1.1);
    expect(t.goal?.kind).toBe('lure');
    expect(s.events.some((e) => e.type === 'tides/turned' && (e.data as { cause: string }).cause === 'firework')).toBe(true);
    const turnedAt = far(t);
    // It walks to where the firework went off (as near as the graph's nodes come), not home.
    let arrived: { x: number; z: number } | null = null;
    for (let i = 0; i < 4 * 81 && !arrived; i++) {
      s.tides.advance(DAY / 81);
      if (t.goal?.kind === 'lure' && t.path.length === 0) arrived = { x: t.x, z: t.z };
      expect(t.camped).toBe(false);
    }
    expect(arrived).not.toBeNull();
    expect(Math.hypot(arrived!.x - lure.x, arrived!.z - lure.z)).toBeLessThan(48);
    expect(far(arrived!)).toBeGreaterThan(turnedAt);
  });

  it('out of a lure’s pull, a tide never hears it', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    s.inv.give('pumpkin-pile', 1);
    s.at(t.x + R.lures.pile.pull + 60, t.z);
    s.use('pumpkin-pile');
    s.seconds(1.1);
    expect(t.goal?.kind).toBe('home');
  });

  it('a car alarm (hold E at a car with a battery) and a vehicle horn both turn a tide', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z, 140, 'wander');
    s.sim.events.emit('vehicle/horn', { x: t.x + 100, z: t.z });
    s.tides.advance(1);
    expect(t.goal?.kind).toBe('lure');
    expect(s.tides.lures().some((l) => l.kind === 'horn')).toBe(true);
    // A searched car, a battery: hold E and its alarm wails (a lure where the car stands).
    const car = worldSites(CONTENT).find((x) => x.kind === 'car-trunk')!;
    s.at(car.x + 1, car.z);
    s.hold(R.lures.alarm.hold + 0.3);
    expect(s.tides.lures().some((l) => l.kind === 'alarm')).toBe(false); // no battery
    s.inv.give('battery', 1);
    s.hold(R.lures.alarm.hold + 0.3);
    expect(s.tides.lures().some((l) => l.kind === 'alarm' && l.x === car.x)).toBe(true);
    expect(s.inv.backpack.count('battery')).toBe(0);
    expect(s.tides.work.why(car.x + 1, car.z)).toBe('busy');
  });

  it('at night a lit grid zone draws a tide within its glow (B46)', () => {
    const s = game({ grid: true });
    s.sim.commands.push('grid/debugFix', { id: 'all' });
    s.step();
    const t = s.place(-150, 80, 140, 'wander'); // near Millbrook
    s.clock.jumpTo('night');
    s.tides.advance(2);
    expect(t.goal?.kind).toBe('glow');
    s.clock.jumpTo('day', undefined, 4);
    s.tides.advance(2);
    expect(t.goal?.kind).not.toBe('glow');
  });
});

describe('home, bodies and the forecast (B47)', () => {
  it('a tide camped at home is tonight’s horde: a bigger night from its side, then it’s gone', () => {
    const quiet = game();
    quiet.clock.jumpTo('dusk');
    const base = quiet.night.plan()!.budget;

    const s = game();
    const t = s.place(HOME.x - 20, HOME.z - 30, 200);
    s.seconds(3);
    expect(t.camped).toBe(true);
    s.clock.jumpTo('dusk');
    expect(s.night.plan()!.budget).toBeGreaterThan(base * 1.5);
    s.clock.jumpTo('night');
    expect(t.size).toBe(0);
    expect(s.events.some((e) => e.type === 'tides/home' && (e.data as { what: string }).what === 'struck')).toBe(true);
  });

  it('lured away before dusk, the night is ordinary again', () => {
    const quiet = game();
    quiet.clock.jumpTo('dusk');
    const base = quiet.night.plan()!.budget;
    const s = game();
    const t = s.place(HOME.x - 20, HOME.z - 30, 200);
    s.seconds(3);
    expect(t.camped).toBe(true);
    s.inv.give('loop-radio', 1);
    s.at(HOME.x + 150, HOME.z + 60);
    s.use('loop-radio');
    s.seconds(2);
    expect(t.camped).toBe(false);
    s.at(HOME.x, HOME.z);
    s.clock.jumpTo('dusk');
    expect(s.night.plan()!.budget).toBeCloseTo(base, 5);
  });

  it('near Rook a tide takes bodies (capped); each one killed is gone from it; far off they melt back', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z, 140, 'wander');
    s.at(t.x + 30, t.z);
    s.seconds(2);
    expect(t.members.length).toBeGreaterThan(0);
    expect(t.members.length).toBeLessThanOrEqual(R.bodies.max);
    const combat = getCombat(s.sim, CONTENT);
    const killed = t.members.slice(0, 5);
    for (const e of killed) combat.hurt({ events: s.sim.events, world: s.sim.world } as SimContext, e, 1e6);
    s.seconds(2);
    expect(t.size).toBe(135);
    s.at(t.x + R.bodies.far + 50, t.z);
    s.seconds(2);
    expect(t.members).toEqual([]);
    expect(t.size).toBe(135);
  });

  it('the radio forecast names the homeward tide, its side and days out, and puts it on the map', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    t.spotted = false;
    const f = s.tides.forecast(3)!;
    expect(f.size).toBe(140);
    expect(f.dir).toMatch(/north/);
    expect(f.days).toBeGreaterThanOrEqual(1);
    expect(s.tides.forecast(3)).toEqual(f);
    expect(t.spotted).toBe(true);
    expect(tidesOf(s.sim)!.map().tides).toHaveLength(1);
  });

  it('a tide passing through a tile sweeps its day roamers along', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    s.tides.advance(DAY / 2);
    const passed = s.tides.graph().nodes[t.from]!;
    expect(tidesOf(s.sim)!.sweptAt(passed.x, passed.z)).toBe(R.sweep.roamers);
    expect(tidesOf(s.sim)!.sweptAt(250, 250)).toBe(1);
  });

  it('the lookout spots the tides around it; a blown bridge is rebuilt with timber', () => {
    const s = game();
    const look = R.lookouts[0]!;
    const t = s.place(look.x + 60, look.z - 220, 140, 'wander');
    t.spotted = false;
    s.at(look.x + 2, look.z);
    s.hold(R.lookout.hold + 0.3);
    expect(t.spotted).toBe(true);
    expect(s.events.some((e) => e.type === 'tides/lookout')).toBe(true);

    const br = s.tides.bridges().find((b) => b.id === 'mill-bridge')!;
    s.inv.give(R.charge.item, 1);
    s.at(br.x + 4, br.z - br.len / 2 - 4);
    s.use(R.charge.item);
    s.seconds(R.charge.fuse + 1);
    expect(s.sim.water!.depth(br.x, br.z)).toBeGreaterThan(s.sim.water!.swim);
    for (const c of R.rebuild.cost) s.inv.give(c.item, c.count);
    s.at(br.ends[0]!.x, br.ends[0]!.z - 1);
    s.hold(R.rebuild.hold + 0.3);
    expect(s.tides.blown('mill-bridge')).toBe(false);
    expect(s.sim.water!.depth(br.x, br.z)).toBe(0);
  });

  it('saves: tides, lures and blown bridges come back', () => {
    const s = game();
    const t = s.place(NORTH.x, NORTH.z);
    s.tides.advance(DAY / 3);
    s.inv.give('firework', 1);
    s.at(t.x + 50, t.z);
    s.use('firework');
    s.seconds(1.1);
    const br = s.tides.bridges()[0]!;
    s.inv.give(R.charge.item, 1);
    s.at(br.x + 3, br.z - br.len / 2 - 3);
    s.use(R.charge.item);
    s.seconds(R.charge.fuse + 1);
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));

    const b = game();
    loadParts(b.sim, saved);
    const u = b.tides.list()[0]!;
    expect(u.x).toBeCloseTo(t.x, 0);
    expect(u.size).toBe(t.size);
    expect(u.goal?.kind).toBe('lure');
    expect(u.path.length).toBeGreaterThan(0);
    expect(b.tides.lures().some((l) => l.kind === 'firework')).toBe(true);
    expect(b.tides.blown(br.id)).toBe(true);
    expect(b.sim.water!.depth(br.x, br.z)).toBeGreaterThan(b.sim.water!.swim);
  });
});
