import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerDriving, type CarState } from '../../src/sim/vehicles';
import { afloat, driftOf, floatStep, mooringAt, restingFloat, rowing } from '../../src/sim/vehicles/buoyancy';
import { registerWater } from '../../src/sim/water';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const W = CONTENT.balance.vehicles.water;
const HOME = CONTENT.bases.get('pinewood-home').home;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const steps = (s: number) => Math.round(s / SIM_STEP);

describe('buoyancy (B36): the hull on the water', () => {
  it('settles to rest from any knock, without ringing or blowing up, at any tick length', () => {
    for (const dt of [1 / 60, SIM_STEP, 0.1, 0.5]) {
      const f = { heave: 0.4, vy: 3, roll: 0.5, vr: -4 };
      let peak = 0;
      for (let i = 0; i < Math.ceil(12 / dt); i++) {
        floatStep(f, 0.4, 0, W.settle, dt);
        peak = Math.max(peak, Math.abs(f.roll));
        expect(Number.isFinite(f.heave + f.roll)).toBe(true);
      }
      expect(peak).toBeLessThanOrEqual(0.6);
      expect(f.heave).toBeCloseTo(-0.2, 3);
      expect(f.roll).toBeCloseTo(0, 3);
    }
  });
  it('a steady lean is held, not overshot by much (critically damped)', () => {
    const f = restingFloat(0.3);
    let most = 0;
    for (let i = 0; i < steps(6); i++) {
      floatStep(f, 0.3, 0.1, W.settle, SIM_STEP);
      most = Math.max(most, f.roll);
    }
    expect(f.roll).toBeCloseTo(0.1, 3);
    expect(most).toBeLessThan(0.11);
  });
  it('afloat by draft; drifts downstream on a river, with the wind on still water; moorings by reach', () => {
    expect(afloat(0.5, 0.4)).toBe(true);
    expect(afloat(0.3, 0.4)).toBe(false);
    const d = driftOf({ x: 3, z: 4 }, 0, 0.05);
    expect(d.x).toBeCloseTo(0.03);
    expect(d.z).toBeCloseTo(0.04);
    expect(driftOf(null, Math.PI / 2, 1).x).toBeCloseTo(1);
    expect(mooringAt(W.moorings, W.moorings[0]!.x + 1, W.moorings[0]!.z, W.moor)?.id).toBe(W.moorings[0]!.id);
    expect(mooringAt(W.moorings, 0, 0, W.moor)).toBeNull();
  });
  it('rowing costs stamina while the oars pull; spent, it crawls', () => {
    expect(rowing(50, true, 3, 1)).toEqual({ cost: 3, top: 1 });
    expect(rowing(50, false, 3, 1).cost).toBe(0);
    expect(rowing(0, true, 3, 1).top).toBeLessThan(0.5);
  });
});

/** Rook at Mirror Lake's pier, with a ready rowboat at the launch spot. */
function lake() {
  const sim = new Simulation(5);
  registerWater(sim, CONTENT, waterOf(map));
  const launch = W.launches[0]!;
  const p = registerPlayer(sim, CONTENT, { x: launch.x - 4, z: launch.z });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  techOf(sim, CONTENT).add('vehicles');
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
  sim.commands.push('vehicle/debugReady', { vehicle: 'rowboat' });
  step(2);
  const boat = g.vehicles().find((v) => v.vehicle === 'rowboat')!;
  T.x[p.eid] = T.px[p.eid] = launch.x - 4;
  T.z[p.eid] = T.pz[p.eid] = launch.z;
  step();
  const car = () => d.car(boat.uid) as CarState;
  const tap = () => {
    interact = true;
    step(2);
    interact = false;
    step(2);
  };
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  return { sim, p, g, d, inv, T, boat, car, step, tap, put, setDrive: (x: Partial<typeof drive>) => (drive = { ...drive, ...x }) };
}

describe('boats (B36): in the game', () => {
  it('a boat waits at its launch spot, floating on the water', () => {
    const s = lake();
    const c = s.car();
    expect(Math.hypot(c.x - W.launches[0]!.x, c.z - W.launches[0]!.z)).toBeLessThan(0.5);
    s.step(steps(3));
    const level = map.water.surfaceAt(c.x, c.z)!.level;
    expect(s.T.y[c.eid]).toBeGreaterThan(level - 0.4);
    expect(s.T.y[c.eid]).toBeLessThan(level + 0.05);
  });

  it('E from the pier gets in; rowing spends stamina; it sits on the water; out on open water there’s no getting out', () => {
    const s = lake();
    s.tap();
    expect(s.d.driving()).toBe(s.boat.uid);
    const start = s.p.Player.stamina[s.p.eid]!;
    s.setDrive({ mx: 0, mz: 1 });
    s.step(steps(4));
    expect(s.p.Player.stamina[s.p.eid]!).toBeLessThan(start - 5);
    expect(s.car().z).toBeGreaterThan(W.launches[0]!.z + 2);
    expect(Math.abs(s.T.y[s.p.eid]! - s.T.y[s.car().eid]!)).toBeLessThan(1e-4);
    s.setDrive({ mz: 0, brake: true });
    s.step(steps(3));
    Object.assign(s.car(), { x: 20, z: -44, heading: Math.PI / 2, vx: 0, vz: 0 }); // mid-river, banks far off
    s.step();
    let refused = false;
    s.sim.events.on('vehicle/noLand', () => (refused = true));
    s.tap();
    expect(refused).toBe(true);
    expect(s.d.driving()).toBe(s.boat.uid);
  });

  it('it runs aground in the shallows instead of onto land', () => {
    const s = lake();
    s.tap();
    s.setDrive({ mx: -1, mz: 0 }); // toward the shore past the pier's end
    s.step(steps(20));
    const c = s.car();
    expect(map.depthAt(c.x, c.z)).toBeGreaterThan(0.2);
  });

  it('left by the pier it is moored and stays put; left out on the water it drifts', () => {
    const s = lake();
    s.tap();
    s.tap();
    expect(s.d.driving()).toBeNull();
    expect(s.boat.moored).toBe(true);
    const at = { x: s.car().x, z: s.car().z };
    s.step(steps(20));
    expect(Math.hypot(s.car().x - at.x, s.car().z - at.z)).toBeLessThan(1e-6);
    s.boat.moored = false;
    s.step(steps(20));
    expect(Math.hypot(s.car().x - at.x, s.car().z - at.z)).toBeGreaterThan(0.3);
    // The drift is saved with it.
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = lake();
    loadParts(t.sim, saved);
    t.step();
    const b = t.g.vehicles().find((v) => v.vehicle === 'rowboat')!;
    expect(b.moored).toBe(false);
    expect(Math.hypot(t.car().x - s.car().x, t.car().z - s.car().z)).toBeLessThan(0.1);
  });

  it('its crates are a cargo pane beside it: what goes in is saved with the boat', () => {
    const s = lake();
    s.step();
    const side = s.inv.side();
    expect(side?.name).toBe(s.boat.name);
    side!.c.add('planks', 5, s.inv.rules);
    s.put(HOME.x, HOME.z);
    s.step();
    expect(s.inv.side()).toBeNull();
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = lake();
    loadParts(t.sim, saved);
    t.put(W.launches[0]!.x - 4, W.launches[0]!.z);
    t.step();
    expect(t.inv.side()?.c.count('planks')).toBe(5);
  });

  it('hauled to the river launch, it floats there', () => {
    const s = lake();
    s.sim.commands.push('vehicle/haul', { uid: s.boat.uid, launch: 'river-bank' });
    s.step(2);
    const r = W.launches.find((l) => l.id === 'river-bank')!;
    expect(Math.hypot(s.car().x - r.x, s.car().z - r.z)).toBeLessThan(0.5);
    expect(map.depthAt(s.car().x, s.car().z)).toBeGreaterThan(0.4);
  });
});
