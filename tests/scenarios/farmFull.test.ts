import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerFarming } from '../../src/sim/farming';
import { harvestOf } from '../../src/sim/farming/grow';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerPower } from '../../src/sim/power';
import { registerRadio } from '../../src/sim/radio';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

const R = CONTENT.balance.farming;
const T = CONTENT.balance.time;
const CYCLE = T.day + T.dusk + T.night + T.dawn;
const plot = (id: string) => R.plots.find((p) => p.structure === id)!;
const crop = (id: string) => R.crops.find((c) => c.id === id)!;

/** Home with the clock, the radio (the weather), power, and farming. Plots are put down directly. */
function farm(seed: number | string = 4) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  inv.stash!.slots.fill(null);
  registerRadio(sim, CONTENT, base, inv, p);
  const power = registerPower(sim, CONTENT, base, inv, p);
  const f = registerFarming(sim, CONTENT, base, inv, p);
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
    const Tr = sim.c.Transform;
    Tr.x[p.eid] = Tr.px[p.eid] = x;
    Tr.z[p.eid] = Tr.pz[p.eid] = z;
  };
  const tap = () => {
    interact = true;
    step();
    interact = false;
    step();
  };
  /** At plot i: E plants (the backpack's seeds of `c`). */
  const plant = (i: number, c: string, n = 30) => {
    inv.backpack.add(crop(c).seed, n, inv.rules);
    sim.commands.push('farming/choose', { crop: c });
    at(base.walls.box[i]!.x, base.walls.box[i]!.z + 1.4);
    tap();
    at(30, 0);
    step();
  };
  const weather = (w: string) => {
    sim.commands.push('radio/debugWeather', { weather: w });
    step();
  };
  const events: string[] = [];
  for (const k of ['farming/flattened', 'farming/crows', 'farming/fertilized'] as const) sim.events.on(k, () => events.push(k));
  return { sim, p, clock, base, inv, power, f, put, step, seconds, at, tap, plant, weather, events };
}

describe('full farming (B42): plots', () => {
  it('a field holds 18 plants, a greenhouse 6; all eight crops grow', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    const house = g.put('greenhouse', 26, 8);
    g.step();
    g.plant(field, 'wheat');
    g.plant(house, 'herbs');
    expect(g.f.bed(field)).toMatchObject({ plants: plot('field').spots, crop: { id: 'wheat' } });
    expect(g.f.bed(house)).toMatchObject({ plants: plot('greenhouse').spots, crop: { id: 'herbs' } });
    expect(R.crops.map((c) => c.id).sort()).toEqual(['corn', 'flax', 'herbs', 'lettuce', 'potato', 'pumpkin', 'sunflower', 'wheat']);
    for (const c of R.crops) expect(CONTENT.items.has(c.seed) && CONTENT.items.has(c.item), c.id).toBe(true);
  });
});

describe('full farming (B42): growth with the weather', () => {
  it('rain waters plots in the open but not the greenhouse; heat dries the open faster', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    const house = g.put('greenhouse', 26, 8);
    g.step();
    g.plant(field, 'corn');
    g.plant(house, 'corn');
    // A dry spell: heat for a third of a day.
    g.weather('heat');
    g.seconds(CYCLE / 3);
    const fieldDry = g.f.bed(field)!.water,
      houseDry = g.f.bed(house)!.water;
    expect(fieldDry).toBeLessThan(houseDry); // heat ×1.5 in the open, none under glass
    g.weather('rain');
    g.step(2);
    expect(g.f.bed(field)!.water).toBe(1);
    expect(g.f.bed(house)!.water).toBeLessThan(1); // the rain doesn't reach it: water it
  });

  it('a storm flattens tall crops in the open a stage, once a day; not short crops, not under glass', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    const bed = g.put('garden-bed', 34, 8);
    const house = g.put('greenhouse', 26, 8);
    g.step();
    g.plant(field, 'sunflower');
    g.plant(bed, 'lettuce');
    g.plant(house, 'corn');
    g.sim.commands.push('farming/debugGrow', { days: 4 });
    g.step();
    const before = [field, bed, house].map((i) => g.f.bed(i)!.stage);
    g.weather('storm');
    g.step(3);
    const after = [field, bed, house].map((i) => g.f.bed(i)!.stage);
    expect(after[0]).toBe(before[0]! - 1); // tall, in the open
    expect(after[1]).toBe(before[1]); // short
    expect(after[2]).toBe(before[2]); // under glass
    g.seconds(5);
    expect(g.f.bed(field)!.stage).toBe(after[0]); // once that day
    expect(g.events.filter((e) => e === 'farming/flattened')).toHaveLength(1);
  });
});

describe('full farming (B42): soil, crows, sprinklers', () => {
  it('compost raises the soil a star (to ★3); each star above the first gives +25% at harvest', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    g.step();
    g.inv.backpack.add(R.soil.compost, 3, g.inv.rules);
    g.at(30, 9.4);
    for (let i = 0; i < 3; i++) g.tap();
    expect(g.f.bed(field)!.soil).toBe(R.soil.max);
    expect(g.inv.backpack.count(R.soil.compost)).toBe(1); // a full plot takes no more
    const c = crop('potato');
    expect(harvestOf(c, 18, 3, R).items).toBe(Math.round(c.yield * 18 * (1 + 2 * R.soil.bonus)));
    expect(harvestOf(c, 18, 1, R).items).toBe(c.yield * 18);
    g.plant(field, 'potato');
    g.sim.commands.push('farming/debugGrow', { days: 10 });
    g.step();
    g.at(30, 9.4);
    g.tap();
    expect(g.inv.backpack.count('potato')).toBe(harvestOf(c, 18, 3, R).items);
  });

  it('crows take plants from open fields in the morning, unless a scarecrow stands near; never from beds', () => {
    let hit = '';
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = farm(seed);
      const field = g.put('field', 30, 8);
      const bed = g.put('garden-bed', 34, 8);
      g.step();
      g.plant(field, 'wheat');
      g.plant(bed, 'lettuce');
      for (let d = 2; d < 6 && !g.events.includes('farming/crows'); d++) {
        g.clock.jumpTo('day', 300, d);
        g.step();
      }
      if (!g.events.includes('farming/crows')) continue;
      hit = String(seed);
      expect(g.f.bed(field)!.plants).toBeLessThan(plot('field').spots);
      expect(g.f.bed(bed)!.plants).toBe(plot('garden-bed').spots);
      break;
    }
    expect(hit).not.toBe('');
    // The same seed with a scarecrow by the field: no crows.
    const g = farm(Number(hit));
    const field = g.put('field', 30, 8);
    g.put(R.crows.scarecrow, 32, 10);
    g.step();
    g.plant(field, 'wheat');
    for (let d = 2; d < 6; d++) {
      g.clock.jumpTo('day', 300, d);
      g.step();
    }
    expect(g.events).not.toContain('farming/crows');
    expect(g.f.bed(field)!.plants).toBe(plot('field').spots);
    expect(g.f.bed(field)!.guarded).toBe(true);
  });

  it('a powered sprinkler keeps the plots near it watered (it runs with the lights, at night)', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    const far = g.put('field', 44, 8);
    const gen = g.put('generator', 34, 12);
    g.put(R.sprinkler.structure, 32, 10);
    g.step();
    g.plant(field, 'corn');
    g.plant(far, 'corn');
    // Fuel for the generator.
    g.at(g.base.walls.box[gen]!.x, g.base.walls.box[gen]!.z + 1.2);
    g.inv.backpack.add('biodiesel', 4, g.inv.rules); // B42: biodiesel runs the generator too
    g.sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: true });
    for (let i = 0; i < Math.round((CONTENT.balance.power.pourTime * 4 + 1) / SIM_STEP); i++) {
      g.sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: true });
      g.sim.step();
    }
    expect(g.power.fuel(gen)).toBeGreaterThan(0);
    expect(g.inv.backpack.count('biodiesel')).toBeLessThan(4);
    g.at(30, 0);
    g.weather('heat');
    g.clock.jumpTo('night', 100, 3);
    g.seconds(60); // an hour or so of the night: the sprinkler runs
    expect(g.f.bed(field)!.water).toBe(1);
    expect(g.f.bed(far)!.water).toBeLessThan(1);
  });

  it('soil and plots are kept in saves', () => {
    const g = farm();
    const field = g.put('field', 30, 8);
    g.step();
    g.inv.backpack.add(R.soil.compost, 1, g.inv.rules);
    g.at(30, 9.4);
    g.tap();
    g.plant(field, 'flax');
    const saved = JSON.parse(JSON.stringify(saveParts(g.sim)));
    const t = farm();
    t.put('field', 30, 8);
    t.step();
    loadParts(t.sim, saved);
    expect(t.f.bed(field)).toMatchObject({ soil: 2, plants: plot('field').spots, crop: { id: 'flax' } });
  });
});
