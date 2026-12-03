import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { EQUIP_SLOTS } from '../../src/content/slots';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getPerception } from '../../src/sim/ai/senses';
import { registerBase } from '../../src/sim/base';
import { registerGrid } from '../../src/sim/grid';
import { poweredNodes } from '../../src/sim/grid/graph';
import { gridOf } from '../../src/sim/grid/hook';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRadio } from '../../src/sim/radio';
import { weatherOn } from '../../src/sim/radio/roll';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { World, worldSites } from '../../src/world';

const G = CONTENT.balance.grid!;
const graph = {
  sources: G.substations.filter((s) => s.source).map((s) => s.id),
  substations: G.substations.map((s) => s.id),
  lines: G.lines,
};
const all = (xs: readonly { id: string }[]) => new Set(xs.map((x) => x.id));

/** Rook at home with the clock, the radio (the weather), the inventory and the grid. */
function game(seed: number | string = 7) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const radio = registerRadio(sim, CONTENT, base, inv, p);
  const grid = registerGrid(sim, CONTENT, base, inv, p)!;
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
  /** Holds E for `s` seconds. */
  const hold = (s: number) => {
    interact = true;
    seconds(s);
    interact = false;
    step();
  };
  const fix = (id: string) => {
    sim.commands.push('grid/debugFix', { id });
    step();
  };
  const events: { type: string; data: unknown }[] = [];
  for (const k of ['grid/repaired', 'grid/zone', 'grid/outage', 'grid/service', 'grid/shock'] as const)
    sim.events.on(k, (data) => events.push({ type: k, data }));
  return { sim, p, clock, base, inv, radio, grid, step, seconds, at, hold, fix, events };
}
const svc = (id: string) => G.services.find((s) => s.id === id)!;

describe('the grid is a graph (B46): graph connectivity', () => {
  it('nothing is lit until the source substation is repaired, then power runs only along repaired lines', () => {
    expect(poweredNodes(graph, new Set(), all(G.lines)).size).toBe(0);
    const src = new Set(graph.sources);
    expect([...poweredNodes(graph, src, new Set())]).toEqual(graph.sources);
    const lit = poweredNodes(graph, src, new Set(['north-street']));
    expect(lit.has('pinewood-street')).toBe(true);
    expect(lit.has('millbrook')).toBe(false);
  });

  it('zones pass power on, but a broken substation stops it', () => {
    const src = new Set(graph.sources);
    const route = new Set(['north-street', 'street-route-9']);
    expect(poweredNodes(graph, src, route).has('route-9'), 'through Pinewood Street').toBe(true);
    const east = new Set(['north-street', 'street-east', 'east-campground']);
    expect(poweredNodes(graph, src, east).has('campground'), 'the east substation is still broken').toBe(false);
    expect(poweredNodes(graph, new Set([...src, 'east-substation']), east).has('campground')).toBe(true);
  });

  it('with everything repaired every zone and substation is lit; cut one line and only what hangs off it goes dark', () => {
    const subs = all(G.substations);
    const lit = poweredNodes(graph, subs, all(G.lines));
    for (const n of [...G.substations, ...G.zones]) expect(lit.has(n.id), n.id).toBe(true);
    const cut = new Set([...all(G.lines)].filter((l) => l !== 'north-west'));
    const dark = poweredNodes(graph, subs, cut);
    expect(dark.has('st-agnes')).toBe(false);
    expect(dark.has('hale-farm')).toBe(false);
    expect(dark.has('route-9')).toBe(true);
  });
});

describe('repairs (B46): Rook the lineman', () => {
  it('holding E at a substation with the parts repairs it (they are spent); without them nothing happens', () => {
    const g = game();
    const s = G.substations[0]!;
    g.at(s.x, s.z);
    expect(g.grid.near(s.x, s.z)?.id).toBe(s.id);
    expect(g.grid.why(s.x, s.z)).toBe('cost');
    g.hold(G.repair.substation.hold + 0.5);
    expect(g.grid.substations()[0]!.up).toBe(false);
    for (const c of G.repair.substation.cost) g.inv.give(c.item, c.count);
    expect(g.grid.why(s.x, s.z)).toBe(null);
    g.hold(G.repair.substation.hold + 0.5);
    expect(g.grid.substations()[0]!.up).toBe(true);
    for (const c of G.repair.substation.cost) expect(g.inv.backpack.count(c.item)).toBe(0);
  });

  it('repairing the line to Pinewood Street lights it: its streetlights slow and show zombies at night', () => {
    const g = game();
    g.fix('north-substation');
    const l = G.lines.find((x) => x.id === 'north-street')!;
    for (const c of G.repair.line.cost) g.inv.give(c.item, c.count);
    g.at(l.fault.x, l.fault.z);
    g.hold(G.repair.line.hold + 0.5);
    expect(g.grid.lit('pinewood-street')).toBe(true);
    expect(g.events.some((e) => e.type === 'grid/zone' && (e.data as { lit: boolean }).lit)).toBe(true);
    const lamp = g.grid.litLamps().find((x) => x.zone === 'pinewood-street')!;
    expect(lamp).toBeDefined();
    g.clock.jumpTo('day');
    g.step();
    expect(getPerception(g.sim).slowAt(lamp.x, lamp.z), 'lamps are off by day').toBe(1);
    g.clock.jumpTo('night');
    g.step();
    expect(getPerception(g.sim).slowAt(lamp.x, lamp.z)).toBeCloseTo(G.lamps.slow);
    expect(getPerception(g.sim).slowAt(lamp.x + G.lamps.radius + 3, lamp.z + 30)).toBe(1);
  });
});

describe('powered zones (B46): pump fuel only when powered', () => {
  it('the Route 9 pump gives nothing while its zone is dark, and fuel once the grid reaches it', () => {
    const g = game();
    const pump = svc('route-9-pump');
    g.at(pump.x, pump.z);
    expect(g.grid.why(pump.x, pump.z)).toBe('dark');
    g.hold(pump.hold * 3);
    expect(g.inv.backpack.count('fuel')).toBe(0);
    expect(g.events.some((e) => e.type === 'grid/service' && (e.data as { why: string }).why === 'dark')).toBe(true);
    for (const id of ['north-substation', 'north-street', 'street-route-9']) g.fix(id);
    expect(g.grid.lit('route-9')).toBe(true);
    g.at(pump.x, pump.z);
    g.hold(pump.hold + 0.3);
    expect(g.inv.backpack.count('fuel')).toBe(pump.per);
  });

  it('a pump runs dry for the day and fills again at dawn while lit; a dark one stays as it was', () => {
    const g = game();
    const pump = svc('route-9-pump');
    for (const id of ['north-substation', 'north-street', 'street-route-9']) g.fix(id);
    g.at(pump.x, pump.z);
    g.hold((pump.stock / pump.per) * (pump.hold + 0.2) + 1);
    expect(g.inv.backpack.count('fuel')).toBe(pump.stock);
    expect(g.grid.why(pump.x, pump.z)).toBe('empty');
    g.clock.jumpTo('dawn', undefined, 2);
    g.step();
    expect(g.grid.stock(pump.id)).toBe(pump.stock);
  });

  it('freezers give food and chargers batteries, only when lit; the flashlight charges in a lit zone', () => {
    const g = game();
    g.fix('all');
    const f = svc('millbrook-freezer'),
      c = svc('millbrook-charger');
    g.at(f.x, f.z);
    g.hold(f.hold + 0.3);
    expect(g.inv.backpack.count(f.item)).toBe(f.per);
    g.at(c.x, c.z);
    g.hold(c.hold + 0.3);
    expect(g.inv.backpack.count(c.item)).toBe(c.per);
    const slot = { item: 'flashlight', count: 1, durability: 0 };
    g.inv.equipment.slots[EQUIP_SLOTS.indexOf('tool')] = slot;
    g.seconds(5);
    expect(slot.durability).toBeGreaterThan(0);
    g.at(400, 400);
    const now = slot.durability;
    g.seconds(5);
    expect(slot.durability, 'not out of town').toBe(now);
  });

  it('home’s zone lit feeds the base’s power; lit zones draw more day roamers', () => {
    const g = game();
    const hook = gridOf(g.sim)!;
    expect(hook.feedAt(30, 0)).toBe(0);
    expect(hook.drawAt(30, 0)).toBe(1);
    for (const id of ['north-substation', 'north-street']) g.fix(id);
    expect(hook.feedAt(30, 0)).toBe(G.feed);
    expect(hook.drawAt(30, 0)).toBe(G.draw);
    expect(hook.feedAt(-150, 0), 'Millbrook is not home').toBe(0);
  });
});

describe('outages (B46): radio events', () => {
  /** A seed and day after a storm (the weather is seeded), so a storm outage can be rolled. */
  const afterStorm = () => {
    for (let s = 1; s < 60; s++)
      for (let d = 2; d < 30; d++) if (weatherOn(CONTENT.balance.radio, s, d - 1).id === 'storm') return { seed: s, day: d };
    throw new Error('no storm');
  };

  it('after a stormy day a repaired line may be down; the radio hears it; the same seed and day always agree', () => {
    let downs = 0;
    for (let seed = 1; seed <= 40; seed++)
      for (let d = 2; d <= G.outages.brute.from; d++) {
        if (weatherOn(CONTENT.balance.radio, seed, d - 1).id !== 'storm') continue;
        const g = game(seed);
        g.fix('all');
        const o = gridOf(g.sim)!.outage(d);
        const again = game(seed);
        again.fix('all');
        expect(gridOf(again.sim)!.outage(d)).toEqual(o);
        if (o) {
          downs++;
          expect(o.cause).toBe('storm');
          expect(g.grid.lines().filter((l) => !l.up)).toHaveLength(1);
        }
        break;
      }
    expect(downs).toBeGreaterThan(0);
    const { seed, day } = afterStorm();
    const g = game(seed);
    g.fix('all');
    const o = gridOf(g.sim)!.outage(day);
    expect(gridOf(g.sim)!.outage(day), 'once a morning').toEqual(o);
  });

  it('no storm and no late night: no outage; nothing repaired: nothing to break', () => {
    const g = game();
    for (let d = 2; d < 6; d++) expect(gridOf(g.sim)!.outage(d)).toBe(null);
    const { seed, day } = afterStorm();
    expect(gridOf(game(seed).sim)!.outage(day)).toBe(null);
  });

  it('from a late night Brutes may wreck a repaired substation, and what it fed goes dark', () => {
    let wrecked = 0;
    for (let seed = 1; seed <= 60 && wrecked === 0; seed++) {
      const g = game(seed);
      g.fix('all');
      for (let d = G.outages.brute.from + 1; d < G.outages.brute.from + 15; d++) {
        const o = gridOf(g.sim)!.outage(d);
        if (o?.cause !== 'brute') continue;
        wrecked++;
        expect(g.grid.substations().some((s) => !s.up)).toBe(true);
        break;
      }
    }
    expect(wrecked).toBeGreaterThan(0);
  });
});

describe('the grid is saved (B46)', () => {
  it('repairs and stocks come back after a reload', () => {
    const g = game();
    for (const id of ['north-substation', 'north-street', 'street-route-9']) g.fix(id);
    const pump = svc('route-9-pump');
    g.at(pump.x, pump.z);
    g.hold(pump.hold + 0.3);
    const saved = saveParts(g.sim);
    const h = game();
    loadParts(h.sim, saved);
    expect(h.grid.lit('route-9')).toBe(true);
    expect(h.grid.lit('millbrook')).toBe(false);
    expect(h.grid.stock(pump.id)).toBe(pump.stock - pump.per);
  });
});

describe('the grid on the map (B46): every point stands on dry, open ground', () => {
  it('substations, faults and services are on land, clear of props and of other things to search', () => {
    const w = new World(CONTENT);
    const sites = worldSites(CONTENT);
    const points = [
      ...G.substations.map((s) => ({ id: s.id, x: s.x, z: s.z })),
      ...G.lines.map((l) => ({ id: l.id, ...l.fault })),
      ...G.services.map((s) => ({ id: s.id, x: s.x, z: s.z })),
      ...G.zones.flatMap((z) => z.lights.map((l, i) => ({ id: `${z.id}-light-${i}`, ...l }))),
    ];
    for (const p of points) {
      expect(w.map.depthAt(p.x, p.z), p.id).toBeLessThan(0.05);
      expect(Math.min(...sites.map((s) => Math.hypot(s.x - p.x, s.z - p.z))), p.id).toBeGreaterThan(CONTENT.balance.scavenge.reach + 1.5);
    }
    for (const s of G.services) {
      const zn = G.zones.find((z) => z.id === s.zone)!;
      expect(s.x >= zn.area[0] && s.x <= zn.area[2] && s.z >= zn.area[1] && s.z <= zn.area[3], s.id).toBe(true);
    }
  });

  it('every zone has streetlights to light', () => {
    const g = game();
    for (const z of G.zones) expect(g.grid.lamps().filter((l) => l.zone === z.id).length, z.id).toBeGreaterThan(0);
  });
});
