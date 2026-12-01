import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { Rng } from '../../src/core/rng';
import { registerBase } from '../../src/sim/base';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { vehicleStats } from '../../src/sim/garage/stats';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerScavenge } from '../../src/sim/scavenge';
import { rollLoot } from '../../src/sim/scavenge/loot';
import { Simulation } from '../../src/sim/simulation';
import { registerRadio } from '../../src/sim/radio';
import { registerClock } from '../../src/sim/time';
import { registerDriving, type CarState } from '../../src/sim/vehicles';
import { rangeOf } from '../../src/sim/vehicles/handling';
import { registerWater } from '../../src/sim/water';
import { worldSites } from '../../src/world';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const V = CONTENT.balance.vehicles;
const W = V.water;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const steps = (s: number) => Math.round(s / SIM_STEP);
const part = (id: string) => CONTENT.items.get(id).part!;
const motorboat = V.vehicles.find((v) => v.id === 'motorboat')!;

describe('the motorboat (B37): fuel and range', () => {
  it('its range is the tank over the outboard’s rate; minutes at its speed', () => {
    expect(rangeOf(15, 1.4, 33).km).toBeCloseTo(10.71, 2);
    expect(rangeOf(15, 1.4, 33).minutes).toBeCloseTo(19.5, 1);
    expect(rangeOf(0, 1.4, 33)).toEqual({ km: 0, minutes: 0 });
    expect(rangeOf(5, 0, 12).km).toBe(Infinity); // rowed: no fuel
    expect(rangeOf(5, 1, 0).minutes).toBe(0);
  });

  it('a bigger outboard is faster, thirstier and louder; the tank sets how far each goes', () => {
    const fitted = (outboard: string) =>
      vehicleStats(
        motorboat,
        {
          hull: { item: 'motorboat-hull', durability: part('motorboat-hull').durability },
          outboard: { item: outboard, durability: part(outboard).durability },
          tank: { item: 'boat-tank', durability: part('boat-tank').durability },
          seat: { item: 'thwart', durability: part('thwart').durability },
        },
        (id) => CONTENT.items.get(id).part,
        1,
      );
    const [mk1, mk2, mk3] = ['outboard-mk1', 'outboard-mk2', 'outboard-mk3'].map(fitted);
    expect(mk1!.speed).toBeLessThan(mk2!.speed);
    expect(mk2!.speed).toBeLessThan(mk3!.speed);
    expect(mk1!.fuel).toBeLessThan(mk3!.fuel);
    expect(mk1!.noise).toBeLessThan(mk3!.noise);
    expect(mk2!.tank).toBe(15);
    // Every outboard gets there and back from Gull Bay to the wrecks (~300 m) on a tank many times over.
    for (const s of [mk1!, mk2!, mk3!]) expect(rangeOf(s.tank, s.fuel, s.speed).km).toBeGreaterThan(5);
    expect(mk2!.cargo).toBe(10);
  });
});

describe('wreck salvage (B37): the tables', () => {
  const wrecks = worldSites(CONTENT).filter((s) => s.kind === 'wreck');
  const table = CONTENT.loot.get(CONTENT.lootables.get('wreck').loot);

  it('every wreck can be salvaged, from its side, with a wrench', () => {
    expect(wrecks.length).toBeGreaterThanOrEqual(2);
    expect(CONTENT.lootables.get('wreck').tool).toBe('wrench');
    for (const s of wrecks) expect(map.depthAt(s.x, s.z), `${s.x},${s.z}`).toBeGreaterThan(0.45); // a boat floats there
  });

  it('salvage gives only what its table lists, seeded the same each time, and outboards turn up', () => {
    const allowed = new Set(table.entries.map((e) => e.item));
    const roll = (seed: number) => rollLoot(table, new Rng(seed));
    expect(roll(7)).toEqual(roll(7));
    const seen = new Map<string, number>();
    for (let s = 1; s <= 400; s++)
      for (const f of roll(s)) {
        expect(allowed.has(f.item), f.item).toBe(true);
        seen.set(f.item, (seen.get(f.item) ?? 0) + f.count);
      }
    expect(seen.get('outboard-mk2') ?? 0).toBeGreaterThan(0);
    expect(seen.get('scrap-metal') ?? 0).toBeGreaterThan(seen.get('outboard-mk2') ?? 0); // scrap is common, outboards rare
    // Every outboard has a way in: Mk I crafted at the Dock, Mk II from wrecks, Mk III from shipping containers.
    expect(CONTENT.recipes.all.some((r) => r.output.item === 'outboard-mk1' && r.station === 'dock')).toBe(true);
    expect(CONTENT.loot.get('container-loot').entries.some((e) => e.item === 'outboard-mk3')).toBe(true);
  });
});

/** Rook on the Gull Bay jetty, a ready motorboat at its launch beside it, a wrench in the pack. */
function bay(seed = 3) {
  const sim = new Simulation(seed);
  registerWater(sim, CONTENT, waterOf(map));
  const jetty = W.moorings.find((m) => m.id === 'gull-bay-jetty')!;
  const p = registerPlayer(sim, CONTENT, { x: jetty.x, z: jetty.z });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.add('wrench', 1, inv.rules);
  techOf(sim, CONTENT).add('vehicles');
  const sc = registerScavenge(sim, CONTENT, p, inv);
  registerRadio(sim, CONTENT, base, inv, p);
  const g = registerGarage(sim, CONTENT, inv, base, p);
  const d = registerDriving(sim, CONTENT, g, inv, base, p);
  const T = sim.c.Transform;
  let interact = false;
  let drive = { mx: 0, mz: 0, brake: false, horn: false, lights: false };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.commands.push('vehicle/drive', drive);
      sim.step();
    }
  };
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const tap = () => {
    interact = true;
    step(2);
    interact = false;
    step(2);
  };
  const ready = (kind: string) => {
    sim.commands.push('vehicle/debugReady', { vehicle: kind });
    step(2);
    put(jetty.x, jetty.z);
    step();
    return g.vehicles().find((v) => v.vehicle === kind)!;
  };
  /** Steers toward (x, z) with the stick until within `near` metres (or out of time). */
  const steer = (x: number, z: number, near: number, seconds: number, uid: number) => {
    for (let i = 0; i < steps(seconds); i++) {
      const c = d.car(uid) as CarState;
      const dx = x - c.x,
        dz = z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist < near) break;
      drive = { ...drive, mx: dx / dist, mz: dz / dist, brake: false };
      step();
    }
    drive = { ...drive, mx: 0, mz: 0, brake: true };
    step(steps(4));
    drive = { ...drive, brake: false };
  };
  return { sim, p, inv, sc, g, d, T, step, put, tap, ready, steer, hold: (on: boolean) => (interact = on) };
}

describe('the sea route (B37): Gull Bay to the lighthouse isle', () => {
  it('the motorboat waits at the Gull Bay jetty; it crosses to the isle jetty, burning fuel, and Rook steps out onto it, tied up', () => {
    const s = bay();
    const boat = s.ready('motorboat');
    const launch = W.launches.find((l) => l.id === 'gull-bay-jetty')!;
    const c = () => s.d.car(boat.uid) as CarState;
    expect(Math.hypot(c().x - launch.x, c().z - launch.z)).toBeLessThan(0.5);
    s.tap();
    expect(s.d.driving()).toBe(boat.uid);
    const fuel = boat.fuel;
    s.steer(277.5, -94.6, 1.2, 40, boat.uid);
    expect(Math.hypot(c().x - 277.5, c().z + 94.6)).toBeLessThan(2.5);
    const stats = s.g.stats(boat.uid)!;
    const used = fuel - boat.fuel;
    expect(used).toBeGreaterThan(0);
    expect(used).toBeLessThan(((stats.fuel * 60) / 1000) * 1.5 + 0.05); // about its rate over a ~25–60 m crossing
    s.tap();
    expect(s.d.driving()).toBeNull();
    const x = s.T.x[s.p.eid]!,
      z = s.T.z[s.p.eid]!;
    expect(s.sim.water!.pier(x, z) || map.depthAt(x, z) === 0).toBe(true); // on the isle's jetty
    expect(boat.moored).toBe(true);
    // From the jetty, the mast is a walk on dry ground.
    const mast = map.def.landmarks.find((l) => l.id === 'relay-mast-4')!;
    for (let t = 0; t <= 1; t += 0.1) {
      const px = 285 + (mast.x - 285) * t,
        pz = -97 + (mast.z + 97) * t;
      expect(map.depthAt(px, pz), `${px},${pz}`).toBe(0);
    }
  });

  it('a rowboat may go out on a calm sea but not in a storm; a raft never', () => {
    for (const [kind, waves, out] of [
      ['rowboat', 1, true],
      ['rowboat', 2.4, false],
      ['raft', 1, false],
      ['motorboat', 2.4, true],
    ] as const) {
      const s = bay();
      const boat = s.ready(kind);
      // Put it on the sea by the jetty (hauled there for the test) and steer for open water.
      const car = s.d.car(boat.uid) as CarState;
      if (car.box >= 0) s.sim.collision.remove(car.box);
      Object.assign(car, { x: 265.5, z: -81, heading: Math.PI / 2, vx: 0, vz: 0, box: -1 });
      boat.at = { x: 265.5, z: -81, rot: Math.PI / 2 };
      s.put(263, -83.4);
      s.step();
      s.sim.commands.push('radio/debugWeather', { weather: waves > 1 ? 'storm' : 'clear' });
      s.tap();
      expect(s.d.driving(), kind).toBe(boat.uid);
      s.steer(272, -81, 0.8, 6, boat.uid); // out toward deeper water
      const moved = Math.hypot((s.d.car(boat.uid) as CarState).x - 265.5, (s.d.car(boat.uid) as CarState).z + 81);
      expect(moved > 1.5, `${kind} at waves ${waves}`).toBe(out);
    }
  });

  it('beside a wreck, holding E in the boat salvages it (with the wrench), and doesn’t try to step out', () => {
    const s = bay(9);
    const boat = s.ready('motorboat');
    s.tap();
    expect(s.d.driving()).toBe(boat.uid);
    const site = worldSites(CONTENT).find((w) => w.kind === 'wreck')!;
    const car = s.d.car(boat.uid) as CarState;
    Object.assign(car, { x: site.x, z: site.z, vx: 0, vz: 0 });
    s.step(2);
    expect(s.sc.target()).toBeGreaterThanOrEqual(0);
    const before = s.inv.backpack.used;
    let refused = 0;
    s.sim.events.on('vehicle/noLand', () => refused++);
    s.hold(true);
    s.step(steps(CONTENT.lootables.get('wreck').hold + 0.5));
    s.hold(false);
    s.step(2);
    expect(s.inv.backpack.used).toBeGreaterThan(before);
    expect(s.d.driving()).toBe(boat.uid);
    expect(refused).toBe(0);
  });
});
