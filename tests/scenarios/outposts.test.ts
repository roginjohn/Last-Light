import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { registerOutposts } from '../../src/sim/outposts';
import { enableSiege } from '../../src/sim/siege';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerSurvival } from '../../src/sim/survival';
import { registerClock } from '../../src/sim/time';

const O = CONTENT.balance.outposts!;
const BASE = CONTENT.bases.get('pinewood-home');
const spot = (id: string) => O.spots.find((s) => s.id === id)!;

function scene(seed = 3) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const survival = registerSurvival(sim, CONTENT, p, inv);
  const night = registerNight(sim, CONTENT, 'first-night');
  enableSiege(sim);
  const b = registerBuilding(sim, CONTENT, base, inv);
  const o = registerOutposts(sim, CONTENT, inv, base, p)!;
  const T = sim.c.Transform;
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const pay = () => {
    for (const c of O.claim.cost) inv.backpack.add(c.item, c.count, inv.rules);
  };
  const claim = (id: string) => {
    const s = spot(id);
    put(s.x + 1, s.z);
    interact = true;
    seconds(O.claim.hold + 0.3);
    interact = false;
    step(2);
  };
  return { sim, p, clock, base, inv, survival, night, b, o, T, step, seconds, put, pay, claim, hold: (on: boolean) => (interact = on) };
}

describe('outposts (B38): claiming', () => {
  it('holding E at an outpost’s camp with the materials claims it (they’re spent); without them it says so', () => {
    const s = scene();
    s.put(spot('hale-farm').x, spot('hale-farm').z);
    s.step();
    expect(s.o.why(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)).toBe('cost');
    s.claim('hale-farm');
    expect(s.o.claimed('hale-farm')).toBe(false);
    s.pay();
    let claimed = '';
    s.sim.events.on('outpost/claimed', (e) => (claimed = e.id));
    s.claim('hale-farm');
    expect(s.o.claimed('hale-farm')).toBe(true);
    expect(claimed).toBe('hale-farm');
    for (const c of O.claim.cost) expect(s.inv.backpack.count(c.item)).toBe(0);
  });

  it('the island outpost needs a boat first (GAME_PLAN O1)', () => {
    const s = scene();
    s.pay();
    s.put(spot('mirror-isle').x, spot('mirror-isle').z);
    s.step();
    expect(s.o.why(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)).toBe('boat');
    s.claim('mirror-isle');
    expect(s.o.claimed('mirror-isle')).toBe(false);
  });

  it('every outpost spot is far enough from home that a night there is a night away', () => {
    for (const o of O.spots)
      expect(Math.hypot(o.x - BASE.home.x, o.z - BASE.home.z), o.id).toBeGreaterThan(CONTENT.balance.director.siege.away);
  });
});

describe('outposts (B38): the camp', () => {
  it('at a claimed outpost its stash is the inventory’s side pane, kept in saves', () => {
    const s = scene();
    s.pay();
    s.claim('millbrook');
    s.step();
    expect(s.inv.side()?.name).toBe(spot('millbrook').name);
    s.inv.side()!.c.add('planks', 7, s.inv.rules);
    s.put(BASE.home.x, BASE.home.z);
    s.step();
    expect(s.inv.side()).toBeNull();
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = scene();
    loadParts(t.sim, saved);
    expect(t.o.claimed('millbrook')).toBe(true);
    expect(t.o.stash('millbrook')?.count('planks')).toBe(7);
  });

  it('an outpost or item from a newer build is kept and saved back unchanged (B62 rollback safety)', () => {
    const s = scene();
    s.pay();
    s.claim('millbrook');
    s.inv.side()?.c.add('planks', 3, s.inv.rules);
    type Slice = { claimed: string[]; stashes: Record<string, ({ item: string } | null)[]> };
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim))) as { outposts: Slice };
    saved.outposts.claimed.push('future-ranch');
    saved.outposts.stashes['future-ranch'] = [{ item: 'future-saddle', count: 1, durability: 50 } as never, null];
    saved.outposts.stashes.millbrook![5] = { item: 'future-saddle', count: 2, durability: 0 } as never;
    const t = scene();
    loadParts(t.sim, saved);
    expect(t.o.claimed('millbrook')).toBe(true);
    expect(t.o.claimed('future-ranch')).toBe(false);
    expect(t.o.stash('millbrook')?.count('planks')).toBe(3);
    const back = JSON.parse(JSON.stringify(saveParts(t.sim))) as { outposts: Slice };
    expect(back.outposts).toEqual(saved.outposts);
  });

  it('a claimed outpost takes a few walls and gates (no stations); its walls aren’t home’s defences', () => {
    const s = scene();
    s.pay();
    s.claim('route-9');
    const o = spot('route-9');
    for (let i = 0; i < 20; i++) s.inv.backpack.add(i % 2 ? 'planks' : 'nails', 40, s.inv.rules);
    const rating = s.base.rating();
    const weakest = s.base.weakest();
    const ctx = { events: s.sim.events } as never;
    for (let i = 0; i < O.walls; i++) {
      const piece = { structure: 'wood-wall', x: Math.round(o.x - 4 + i * 2), z: Math.round(o.z + 4), rot: 0 as const };
      expect(s.b.check(piece), `wall ${i}`).toBeNull();
      s.base.edit.add(ctx, CONTENT.structures.get('wood-wall'), piece.x, piece.z, piece.rot);
    }
    expect(s.b.check({ structure: 'wood-wall', x: Math.round(o.x + 4), z: Math.round(o.z - 4), rot: 0 })).toBe('limit');
    expect(s.base.rating()).toBe(rating);
    expect(s.base.weakest()).toBe(weakest);
    // Unclaimed ground, and stations: out of the build area.
    expect(s.b.check({ structure: 'wood-wall', x: Math.round(spot('hale-farm').x), z: Math.round(spot('hale-farm').z + 4), rot: 0 })).toBe(
      'area',
    );
    expect(s.b.check({ structure: 'sawhorse', x: Math.round(o.x - 4), z: Math.round(o.z - 4), rot: 0 })).toBe('area');
  });

  it('asleep in its bed at dusk: the night passes, the home’s siege is simulated, Rook wakes rested at dawn', () => {
    const s = scene();
    s.pay();
    s.claim('campground');
    s.clock.jumpTo('dusk', 40, 4);
    s.step();
    let report: { waves: number } | null = null;
    s.sim.events.on('siege/report', (e) => (report = e));
    s.hold(true);
    s.seconds(O.sleep + 0.3);
    s.hold(false);
    s.step(3);
    expect(s.clock.phase()).toBe('dawn');
    expect(report).not.toBeNull();
    expect(report!.waves).toBeGreaterThan(0);
    // By day the bed does nothing.
    expect(s.o.holding()).toBeNull();
  });
});

describe('fast travel (B38): by day, between home and claimed outposts', () => {
  it('from home to a claimed outpost: Rook is there, the clock moved on by the trip, food and water dropped', () => {
    const s = scene();
    s.pay();
    s.claim('gull-bay');
    s.put(BASE.home.x, BASE.home.z);
    s.clock.jumpTo('day', 400, 2);
    s.step();
    expect(s.o.node()).toBe('home');
    const left = s.clock.phaseLeft();
    const food = s.survival.need('food');
    const trip = s.o.travelSeconds('gull-bay');
    expect(trip).toBeCloseTo(Math.hypot(spot('gull-bay').x - BASE.home.x, spot('gull-bay').z - BASE.home.z) / O.travel.speed, 3);
    s.sim.commands.push('outpost/travel', { to: 'gull-bay' });
    s.step();
    expect(Math.hypot(s.T.x[s.p.eid]! - spot('gull-bay').x, s.T.z[s.p.eid]! - spot('gull-bay').z)).toBeLessThan(2);
    expect(left - s.clock.phaseLeft()).toBeGreaterThan(trip - 0.2);
    expect(s.survival.need('food')).toBeLessThan(food - 0.5);
    expect(s.o.node()).toBe('gull-bay');
    // And back home.
    expect(s.o.travelWhy('home')).toBeNull();
    s.sim.commands.push('outpost/travel', { to: 'home' });
    s.step();
    expect(s.o.node()).toBe('home');
  });

  it('never at night, never too late in the day, only between places Rook holds', () => {
    const s = scene();
    s.pay();
    s.claim('hale-farm');
    expect(s.o.travelWhy('millbrook')).toBe('unknown');
    s.put(0, 80); // the middle of nowhere
    s.clock.jumpTo('day', 400, 2);
    s.step();
    expect(s.o.travelWhy('hale-farm')).toBe('away');
    s.put(BASE.home.x, BASE.home.z);
    s.step();
    expect(s.o.travelWhy('home')).toBe('here');
    s.clock.jumpTo('day', 5, 2);
    s.step();
    expect(s.o.travelWhy('hale-farm')).toBe('late');
    s.clock.jumpTo('night', 100, 2);
    s.step();
    expect(s.o.travelWhy('hale-farm')).toBe('night');
    let refused = '';
    s.sim.events.on('outpost/refused', (e) => (refused = e.reason));
    s.sim.commands.push('outpost/travel', { to: 'hale-farm' });
    s.step();
    expect(refused).toBe('night');
  });
});
