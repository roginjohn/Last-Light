import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerFarming } from '../../src/sim/farming';
import { growStep, stageOf, type Bed } from '../../src/sim/farming/grow';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRadio } from '../../src/sim/radio';
import { weatherOn } from '../../src/sim/radio/roll';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerWater } from '../../src/sim/water';
import { getZombies } from '../../src/sim/zombies';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const R = CONTENT.balance.farming;
const BED_PLOT = R.plots.find((p) => p.structure === 'garden-bed')!;
const SPOTS = BED_PLOT.spots;
const TIME = CONTENT.balance.time;
const CYCLE = TIME.day + TIME.dusk + TIME.night + TIME.dawn;
const crop = (id: string) => R.crops.find((c) => c.id === id)!;
const seconds = (s: number) => Math.round(s / SIM_STEP);
const map = new WorldMap(CONTENT.maps.get('pinewood'));
/** A garden bed's spot at home (open ground inside the build area). */
const BED = { x: 30, z: 6 };

describe('farming (B28): growth math', () => {
  const grow = (id: string, days: number, water = 1, heat = 1) => {
    const b: Bed = { crop: id, plants: 6, grown: 0, water, soil: 1 };
    const steps = Math.round((days * CYCLE) / 1);
    for (let i = 0; i < steps; i++) {
      if (water >= 1) b.water = 1; // kept watered
      growStep(b, crop(id), R, { dt: 1, cycle: CYCLE, heat });
    }
    return b;
  };

  it('a watered crop is ready after its days, in four visible stages', () => {
    for (const c of R.crops) {
      expect(stageOf(grow(c.id, c.days - 0.05).grown), c.id).toBe(2);
      expect(stageOf(grow(c.id, c.days + 0.01).grown), c.id).toBe(3);
    }
    expect([0, 0.34, 0.67, 1].map(stageOf)).toEqual([0, 1, 2, 3]);
  });

  it('a full bed dries in about a day (thirsty crops sooner, heat sooner); a dry bed stops growing; nothing rots', () => {
    const dryAfter = (id: string, heat = 1) => {
      const b: Bed = { crop: id, plants: 6, grown: 0, water: 1, soil: 1 };
      let t = 0;
      while (b.water > 0 && t < CYCLE * 3) [t] = [t + 1, growStep(b, crop(id), R, { dt: 1, cycle: CYCLE, heat })];
      return t / CYCLE;
    };
    expect(dryAfter('corn')).toBeCloseTo(1 / (R.water.drain * R.water.medium), 1);
    expect(dryAfter('lettuce')).toBeLessThan(dryAfter('corn'));
    expect(dryAfter('potato')).toBeGreaterThan(dryAfter('corn'));
    expect(dryAfter('corn', 1.5)).toBeCloseTo(dryAfter('corn') / 1.5, 1);
    const dry: Bed = { crop: 'corn', plants: 6, grown: 0.4, water: 0, soil: 1 };
    growStep(dry, crop('corn'), R, { dt: 100, cycle: CYCLE, heat: 1 });
    expect(dry.grown).toBe(0.4);
    const ready: Bed = { crop: 'potato', plants: 6, grown: 1, water: 0, soil: 1 };
    growStep(ready, crop('potato'), R, { dt: CYCLE * 10, cycle: CYCLE, heat: 1 });
    expect(stageOf(ready.grown)).toBe(3);
  });

  it('a bed of six feeds part of a day: 30–45 food a day on average for every food crop (B42: the others are materials)', () => {
    const need = 0.075 * CYCLE; // survival.json food drain at rest, per day
    for (const c of R.crops.filter((x) => CONTENT.items.get(x.item).use?.food)) {
      const food = CONTENT.items.get(c.item).use?.food ?? 0;
      const perDay = (food * c.yield * SPOTS) / c.days;
      expect(perDay, c.id).toBeGreaterThanOrEqual(30);
      expect(perDay, c.id).toBeLessThanOrEqual(45);
      expect(perDay / need, c.id).toBeLessThan(1); // part of it, never all
    }
  });
});

/** Rook at home with a base, the clock, inventory and farming (the water for the can; the radio for rain). */
function home(o: { radio?: boolean; seed?: number } = {}) {
  const sim = new Simulation(o.seed ?? 4);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  if (o.radio) registerRadio(sim, CONTENT, base, inv, p);
  const farm = registerFarming(sim, CONTENT, base, inv, p);
  const ctx = { events: sim.events } as SimContext;
  const bed = base.edit.add(ctx, CONTENT.structures.get(BED_PLOT.structure), BED.x, BED.z, 0);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const tap = () => {
    interact = true;
    step();
    interact = false;
    step();
  };
  const at = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const events: string[] = [];
  for (const k of [
    'farming/planted',
    'farming/watered',
    'farming/filled',
    'farming/harvested',
    'farming/ready',
    'farming/dry',
    'farming/trampled',
    'farming/rained',
  ] as const)
    sim.events.on(k, () => events.push(k));
  at(BED.x, BED.z + 1.2);
  step();
  return { sim, p, clock, base, inv, farm, bed, step, tap, at, events };
}

describe('farming (B28): at the bed', () => {
  it('plants the starter seeds from the stash, six to a bed; harvests the yield and seeds back', () => {
    const g = home();
    const potatoes = () => g.inv.backpack.count('potato');
    expect(g.farm.actionAt(BED.x, BED.z + 1.2)).toEqual({ kind: 'plant', bed: g.bed });
    g.sim.commands.push('farming/choose', { crop: 'potato' });
    g.step();
    const seeds = g.inv.stash!.count('seed-potatoes');
    g.tap();
    expect(g.events).toContain('farming/planted');
    expect(g.inv.stash!.count('seed-potatoes')).toBe(seeds - SPOTS);
    const b = g.farm.bed(g.bed)!;
    expect(b.crop?.id).toBe('potato');
    expect(b.plants).toBe(SPOTS);
    // Ready (debug growth), then harvest.
    g.sim.commands.push('farming/debugGrow', { days: crop('potato').days });
    g.step();
    expect(g.farm.bed(g.bed)!.stage).toBe(3);
    expect(g.events).toContain('farming/ready');
    g.tap();
    expect(g.events).toContain('farming/harvested');
    expect(potatoes()).toBe(crop('potato').yield * SPOTS);
    expect(g.inv.backpack.count('seed-potatoes')).toBe(Math.round(crop('potato').seedsBack * SPOTS));
    expect(g.farm.bed(g.bed)!.crop).toBeNull();
  });

  it('grows in real game time while watered: a bed planted and kept wet is ready after its days', () => {
    const g = home();
    g.sim.commands.push('farming/choose', { crop: 'lettuce' });
    g.step();
    g.tap();
    let t = 0;
    const days = crop('lettuce').days;
    // Kept wet (debug growth of 0 days tops the water up; the can is tested below).
    while (g.farm.bed(g.bed)!.stage < 3 && t < seconds((days + 0.5) * CYCLE)) {
      if (g.farm.bed(g.bed)!.water < 0.3) g.sim.commands.push('farming/debugGrow', { days: 0 });
      g.step(20);
      t += 20;
    }
    expect(g.farm.bed(g.bed)!.stage).toBe(3);
    expect((t * SIM_STEP) / CYCLE).toBeGreaterThan(days - 0.1);
    expect((t * SIM_STEP) / CYCLE).toBeLessThan(days + 0.2);
  });

  it('the watering can: filled at the lake, it waters a dry bed and comes back empty', () => {
    const g = home();
    g.sim.commands.push('farming/debugKit', {});
    g.step();
    expect(g.farm.can()).toBe('empty');
    g.sim.commands.push('farming/choose', { crop: 'corn' });
    g.step();
    g.tap();
    // Let it dry out.
    g.step(seconds(CYCLE * 1.1));
    expect(g.farm.bed(g.bed)!.water).toBe(0);
    expect(g.events).toContain('farming/dry');
    const grown = g.farm.bed(g.bed)!.grown;
    g.step(seconds(60));
    expect(g.farm.bed(g.bed)!.grown).toBe(grown); // dry: no growth
    // To the lake's shore, fill up.
    // The shore: 1.5 m back from where the lake gets 0.35 m deep.
    const lake = map.def.water.lakes[0]!;
    let sx = lake.x - lake.rx - 4;
    while (map.depthAt(sx, lake.z) < 0.35) sx += 0.25;
    sx -= 1.5;
    g.at(sx, lake.z);
    g.step();
    expect(g.farm.actionAt(sx, lake.z)?.kind).toBe('fill');
    g.tap();
    expect(g.farm.can()).toBe('full');
    // Home, water the bed.
    g.at(BED.x, BED.z + 1.2);
    g.step();
    expect(g.farm.actionAt(BED.x, BED.z + 1.2)?.kind).toBe('water');
    g.tap();
    expect(g.farm.bed(g.bed)!.water).toBeGreaterThan(0.9);
    expect(g.farm.can()).toBe('empty');
    g.step(seconds(60));
    expect(g.farm.bed(g.bed)!.grown).toBeGreaterThan(grown);
  });

  it('nothing to do: no seeds, nothing growing, no prompt (E stays free for other things)', () => {
    const g = home();
    g.inv.stash!.slots.fill(null);
    g.inv.backpack.slots.fill(null);
    g.step();
    expect(g.farm.actionAt(BED.x, BED.z + 1.2)).toBeNull();
    expect(g.base.claimed(BED.x, BED.z + 1.2)).toBe(false);
  });
});

describe('farming (B28): rain, zombies and saves', () => {
  it('a rainy day fills every bed (and says so once)', () => {
    const rainy = (() => {
      for (let d = 2; d < 80; d++) if (weatherOn(CONTENT.balance.radio, 4, d).rain) return d;
      throw new Error('no rain in 80 days');
    })();
    const g = home({ radio: true });
    g.sim.commands.push('farming/choose', { crop: 'potato' });
    g.step();
    g.tap();
    g.clock.jumpTo('day', 300, rainy);
    g.step(seconds(2));
    expect(g.farm.raining()).toBe(true);
    expect(g.farm.bed(g.bed)!.water).toBe(1);
    g.step(seconds(60));
    expect(g.farm.bed(g.bed)!.water).toBe(1);
    expect(g.events.filter((e) => e === 'farming/rained')).toHaveLength(1);
  });

  it('a zombie walking through a planted bed knocks it back a stage (never destroys it); Rook never does', () => {
    const g = home();
    g.sim.commands.push('farming/debugKit', {}); // corn seeds
    g.sim.commands.push('farming/choose', { crop: 'corn' });
    g.step();
    g.tap();
    g.sim.commands.push('farming/debugGrow', { days: crop('corn').days * 0.7 });
    g.step();
    expect(g.farm.bed(g.bed)!.stage).toBe(2);
    g.at(BED.x, BED.z); // Rook in the bed
    g.step(seconds(1));
    expect(g.farm.bed(g.bed)!.stage).toBe(2);
    getZombies(g.sim, CONTENT).spawn('walker', BED.x + 0.3, BED.z, 1);
    g.at(30, 0);
    g.step(2);
    expect(g.events).toContain('farming/trampled');
    expect(g.farm.bed(g.bed)!.stage).toBe(1);
    expect(g.farm.bed(g.bed)!.crop?.id).toBe('corn');
  });

  it('beds, crops, growth and water come back after a save and load', () => {
    const a = home();
    a.sim.commands.push('farming/choose', { crop: 'pumpkin' });
    a.sim.commands.push('farming/debugKit', {});
    a.step();
    a.tap();
    a.sim.commands.push('farming/debugGrow', { days: 3 });
    a.step(seconds(10));
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = home({ seed: 9 });
    loadParts(b.sim, data);
    b.step();
    const x = a.farm.bed(a.bed)!,
      y = b.farm.bed(b.bed)!;
    expect(y.crop?.id).toBe('pumpkin');
    expect(y.plants).toBe(x.plants);
    expect(y.grown).toBeCloseTo(x.grown, 3);
    expect(y.water).toBeCloseTo(x.water, 2);
  });
});

describe('farming (B28): content', () => {
  it('beds come with Farming tech; the can by hand; stew and baked potato at the kitchen; corn is bait', () => {
    const bed = CONTENT.structures.get(BED_PLOT.structure);
    expect(bed.kind).toBe('bed');
    expect(bed.tech).toBe('farming');
    expect(CONTENT.tech.get('farming').requires).toContain('basic-tools');
    const recipe = (out: string) => CONTENT.recipes.all.find((r) => r.output.item === out)!;
    expect(recipe('watering-can').station).toBe('hand');
    expect(recipe('veg-stew').station).toBe('kitchen');
    expect(recipe('baked-potato').station).toBe('kitchen');
    expect(CONTENT.balance.fishing.bait).toContain('corn');
  });

  it('seeds come from the stash at the start, houses, shops and supply drops; rain is a weather', () => {
    const stash = CONTENT.balance.inventory.stash.map((s) => s.item);
    expect(stash).toContain('seed-potatoes');
    expect(stash).toContain('lettuce-seeds');
    const tables = ['house-loot', 'shop-loot', 'supply-food'].flatMap((t) => CONTENT.loot.get(t).entries.map((e) => e.item));
    for (const c of R.crops) expect(tables, c.seed).toContain(c.seed);
    expect(CONTENT.balance.radio.weather.kinds.some((k) => k.rain)).toBe(true);
  });
});
