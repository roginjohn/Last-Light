import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { weatherEffects } from '../../src/features/views/radioView';
import { getNoise, getPerception } from '../../src/sim/ai/senses';
import { registerBase } from '../../src/sim/base';
import { registerHazards } from '../../src/sim/hazards';
import { warmthStep, type Exposure } from '../../src/sim/hazards/warmth';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRadio } from '../../src/sim/radio';
import { rollMorning, weatherOn } from '../../src/sim/radio/roll';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

const H = CONTENT.balance.hazards!;
const R = CONTENT.balance.radio;
const kind = (id: string) => R.weather.kinds.find((k) => k.id === id)!;

/** Home with the clock, the radio (the weather), the inventory and hazards. */
function game(seed: number | string = 7) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  inv.stash!.slots.fill(null);
  const radio = registerRadio(sim, CONTENT, base, inv, p);
  const hz = registerHazards(sim, CONTENT, base, inv, p)!;
  const ctx = { events: sim.events } as SimContext;
  const put = (id: string, x: number, z: number) => base.edit.add(ctx, CONTENT.structures.get(id), x, z, 0);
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
  const weather = (w: string) => {
    sim.commands.push('radio/debugWeather', { weather: w });
    step();
  };
  const tap = () => {
    interact = true;
    step();
    interact = false;
    step();
  };
  const events: { type: string; data: unknown }[] = [];
  for (const k of ['hazards/fire', 'hazards/lightning', 'hazards/toxic', 'hazards/tank', 'hazards/warmth'] as const)
    sim.events.on(k, (data) => events.push({ type: k, data }));
  return { sim, p, clock, base, inv, radio, hz, put, step, seconds, at, weather, tap, events };
}
const flammableWalls = (g: ReturnType<typeof game>) =>
  g.base.walls.structure.map((s, i) => (H.fire.burns.includes(s ?? '') && g.base.walls.exists[i] ? i : -1)).filter((i) => i >= 0);

describe('weather (B44): effect modifiers', () => {
  it('rain and storms cover your noise; fog and rain shorten zombies’ sight', () => {
    const g = game();
    for (const id of ['clear', 'rain', 'storm', 'fog']) {
      g.weather(id);
      expect(getNoise(g.sim).scale, id).toBeCloseTo(kind(id).noise, 5);
      expect(getPerception(g.sim).visibility(40, 0), id).toBeCloseTo(kind(id).sight, 5);
    }
    g.weather('rain');
    const board = getNoise(g.sim);
    const now = g.sim.tick * SIM_STEP;
    board.emit(30, 0, 10, now, true);
    expect(board.loudness(now, 1)).toBeCloseTo(10 * kind('rain').noise, 5);
  });

  it('warmth: nights away from home chill (faster wet, slower in a jacket); hot days heat; home brings it back', () => {
    const W = H.warmth;
    const none: Exposure = { home: false, night: false, hotDay: false, wet: false, swimming: false, jacket: false };
    const run = (x: Partial<Exposure>, s = 10, from = 0) => warmthStep(from, W, { ...none, ...x }, s);
    expect(run({ night: true })).toBeCloseTo(-W.night * 10, 6);
    expect(run({ night: true, wet: true })).toBeCloseTo(-W.night * W.wet * 10, 6);
    expect(run({ night: true, jacket: true })).toBeCloseTo(-W.night * W.jacketCut * 10, 6);
    expect(run({ night: true, home: true })).toBe(0); // home at night: no chill
    expect(run({ hotDay: true })).toBeCloseTo(W.heat * 10, 6);
    expect(run({ swimming: true })).toBeCloseTo(-W.swim * 10, 6);
    expect(run({ home: true }, 1, -0.5)).toBeCloseTo(-0.5 + W.recover, 6);
    expect(run({ night: true }, 1e6)).toBe(-1); // clamped
  });

  it('toxic zones build toxin unless a mask with a filter is worn; the filter is used up', () => {
    const g = game();
    const zone = H.toxic.zones[0]!;
    g.at(zone.x, zone.z);
    g.seconds(5);
    expect(g.hz.toxin()).toBeCloseTo(H.toxic.rate * 5, 1);
    g.at(30, 0);
    g.seconds(200);
    expect(g.hz.toxin()).toBe(0);
    // The mask takes the head slot (the cap comes off).
    const head = g.inv.equipment.slots.findIndex((x) => x && CONTENT.items.get(x.item).equip === 'head');
    if (head >= 0) g.inv.equipment.slots[head] = null;
    expect(g.inv.equipment.add(H.toxic.mask, 1, g.inv.rules)).toBe(0);
    g.inv.backpack.add(H.toxic.filter, 1, g.inv.rules);
    g.at(zone.x, zone.z);
    g.seconds(5);
    expect(g.hz.toxin()).toBe(0);
    expect(g.hz.masked()).toBe(true);
    expect(g.inv.backpack.count(H.toxic.filter)).toBe(0); // in the mask now
    g.seconds(H.toxic.filterSeconds);
    expect(g.hz.filter()).toBe(0);
    expect(g.hz.toxin()).toBeGreaterThan(0); // spent: it builds again
  });

  it('the radio panel lists what the day does: rain covers noise, blocks fire, chills; storms strike', () => {
    const fx = { wet: H.warmth.wet, tankEvery: H.tank.every, hourSeconds: 33.75 };
    const rain = Object.fromEntries(weatherEffects(kind('rain'), fx).map((e) => [e.id, e]));
    expect(rain.noise).toMatchObject({ value: '−30%', good: true });
    expect(rain.sight).toMatchObject({ value: '−25%', good: true });
    expect(rain.fire?.good).toBe(true);
    expect(rain.wet?.value).toBe(`×${H.warmth.wet}`);
    expect(weatherEffects(kind('storm'), fx).some((e) => e.id === 'lightning')).toBe(true);
    expect(weatherEffects(kind('clear'), fx)).toEqual([]);
  });

  it('the rain tank fills the stash in wet weather, up to its cap', () => {
    const g = game();
    g.weather('rain');
    g.seconds(H.tank.every * (H.tank.max + 3));
    expect(g.inv.stash!.count(H.tank.item)).toBe(H.tank.max);
    const dry = game();
    dry.weather('clear');
    dry.seconds(H.tank.every * 3);
    expect(dry.inv.stash!.count(H.tank.item)).toBe(0);
  });
});

describe('fire (B44): spread is bounded', () => {
  it('never more than max at once, and every fire ends', () => {
    const g = game();
    g.weather('clear');
    const walls = flammableWalls(g);
    expect(walls.length).toBeGreaterThan(H.fire.max);
    g.sim.commands.push('hazards/debugIgnite', { wall: walls[0]! });
    let peak = 0;
    for (let s = 0; s < 1800 && (s < 2 || g.hz.burning().length > 0); s++) {
      g.seconds(1);
      peak = Math.max(peak, g.hz.burning().length);
    }
    expect(peak).toBeLessThanOrEqual(H.fire.max);
    expect(g.events.some((e) => e.type === 'hazards/fire' && (e.data as { what: string }).what === 'spread')).toBe(true);
    expect(g.hz.burning()).toEqual([]);
  });

  it('never spreads in wet weather; a fire burns out on its own', () => {
    const g = game();
    g.weather('rain');
    g.sim.commands.push('hazards/debugIgnite', { wall: flammableWalls(g)[0]! });
    g.seconds(H.fire.burn + 2);
    expect(g.events.filter((e) => e.type === 'hazards/fire').map((e) => (e.data as { what: string }).what)).toEqual(['lit', 'out']);
  });

  it('E with water puts it out (the bottle is used)', () => {
    const g = game();
    g.weather('rain');
    const w = flammableWalls(g)[0]!;
    g.sim.commands.push('hazards/debugIgnite', { wall: w });
    g.step();
    g.inv.backpack.add(H.fire.water[0]!, 1, g.inv.rules);
    const b = g.base.walls.box[w]!;
    g.at(b.x + 1, b.z + 1);
    expect(g.hz.dousable(b.x + 1, b.z + 1)).toBe(w);
    g.tap();
    expect(g.hz.burning()).toEqual([]);
    expect(g.inv.backpack.count(H.fire.water[0]!)).toBe(0);
  });
});

describe('lightning (B44)', () => {
  it('a rod nearby takes the strike; without one a floodlight goes out or wood catches', () => {
    const bare = game();
    bare.put('floodlight', 30, 6);
    bare.step();
    for (let i = 0; i < 6; i++) {
      bare.sim.commands.push('hazards/debugStrike', {});
      bare.step();
    }
    const hits = bare.events.filter((e) => e.type === 'hazards/lightning').map((e) => (e.data as { hit: string }).hit);
    expect(hits.length).toBe(6);
    expect(hits.every((h) => h === 'light' || h === 'fire')).toBe(true);

    const rod = game();
    rod.put(H.lightning.rod, 30, 4);
    rod.step();
    for (let i = 0; i < 6; i++) {
      rod.sim.commands.push('hazards/debugStrike', {});
      rod.step();
    }
    const near = rod.events.filter((e) => e.type === 'hazards/lightning').map((e) => (e.data as { hit: string }).hit);
    expect(near).toContain('rod');
  });

  it('strikes only come in storms', () => {
    const g = game();
    g.weather('rain');
    g.seconds(H.lightning.every[1] * 4);
    expect(g.events.some((e) => e.type === 'hazards/lightning')).toBe(false);
    g.weather('storm');
    g.seconds(H.lightning.every[1] * 6);
    expect(g.events.some((e) => e.type === 'hazards/lightning')).toBe(true);
  });
});

describe('forecast (B44): five days, and accurate', () => {
  it('the morning forecast lists five days, and each is the weather that day brings', () => {
    for (const seed of [7, 'pinewood', 99])
      for (const day of [1, 4, 12]) {
        const w = rollMorning(R, { seed, day, bigNight: false, points: [] })[0]!;
        expect(w.kind).toBe('weather');
        const forecast = (w as { forecast: string[] }).forecast;
        expect(forecast).toHaveLength(5);
        forecast.forEach((id, i) => expect(id).toBe(weatherOn(R, seed, day + i).id));
      }
  });

  it('the forecast comes true in the world: each forecast day, the sim’s weather is that one', () => {
    const g = game(11);
    const forecast = Array.from({ length: 5 }, (_, i) => weatherOn(R, 11, 3 + i).id);
    forecast.forEach((id, i) => {
      g.clock.jumpTo('day', 300, 3 + i);
      g.step(2);
      expect(g.radio.weather().id, `day ${3 + i}`).toBe(id);
    });
  });
});

describe('hazards (B44): saves', () => {
  it('fire, warmth, toxin and the filter come back after a save and load', () => {
    const a = game();
    a.weather('rain');
    const w = flammableWalls(a)[0]!;
    a.sim.commands.push('hazards/debugIgnite', { wall: w });
    a.at(H.toxic.zones[0]!.x, H.toxic.zones[0]!.z);
    a.seconds(4);
    const saved = JSON.parse(JSON.stringify(saveParts(a.sim)));
    const b = game();
    loadParts(b.sim, saved);
    expect(b.hz.burning().map((f) => f.wall)).toEqual([w]);
    expect(b.hz.toxin()).toBeCloseTo(a.hz.toxin(), 5);
    expect(b.hz.warmth()).toBeCloseTo(a.hz.warmth(), 5);
  });
});
