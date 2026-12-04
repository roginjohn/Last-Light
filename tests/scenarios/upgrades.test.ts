import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import type { Vehicle } from '../../src/content/schemas';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { getCombat } from '../../src/sim/combat';
import { techOf } from '../../src/sim/crafting/tech';
import { registerFishing } from '../../src/sim/fishing';
import { registerGarage } from '../../src/sim/garage';
import { vehicleStats, type Fitted } from '../../src/sim/garage/stats';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerDriving } from '../../src/sim/vehicles';
import { windShare } from '../../src/sim/vehicles/motion';
import { registerWater } from '../../src/sim/water';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const V = CONTENT.balance.vehicles;
const A = V.aboard!;
const HOME = CONTENT.bases.get('pinewood-home').home;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const vehicle = (id: string): Vehicle => V.vehicles.find((x) => x.id === id)!;
const partOf = (item: string) => (CONTENT.items.has(item) ? CONTENT.items.get(item).part : undefined);
const whole = (item: string): Fitted => ({ item, durability: partOf(item)!.durability });
const stats = (id: string, parts: Record<string, string>) =>
  vehicleStats(vehicle(id), Object.fromEntries(Object.entries(parts).map(([s, i]) => [s, whole(i)])), partOf, V.wornShare);

describe('upgrades (B49): stat math', () => {
  it('a sail gives a boat its wind speed, less as it wears; plating armours it; a hook salvages faster', () => {
    const base = { hull: 'motorboat-hull', outboard: 'outboard-mk2', tank: 'boat-tank', seat: 'thwart' };
    const plain = stats('motorboat', base);
    const up = stats('motorboat', { ...base, sail: 'boat-sail', plating: 'hull-plating', hook: 'salvage-hook' });
    expect(plain).toMatchObject({ sail: 0, armor: 0, salvage: 0 });
    expect(up.sail).toBe(partOf('boat-sail')!.stats.sail);
    expect(up.armor).toBeCloseTo(partOf('hull-plating')!.stats.armor!, 5);
    expect(up.salvage).toBeCloseTo(partOf('salvage-hook')!.stats.salvage!, 5);
    expect(up.speed).toBe(plain.speed); // under the engine, a sail adds nothing
    const worn = vehicleStats(
      vehicle('motorboat'),
      { ...Object.fromEntries(Object.entries(base).map(([s, i]) => [s, whole(i)])), sail: { item: 'boat-sail', durability: 0 } },
      partOf,
      V.wornShare,
    );
    expect(worn.sail).toBeCloseTo(up.sail * V.wornShare, 5);
  });

  it('the van and the armored truck top out at their handling’s cap, whatever the engine; armour stays under 0.9', () => {
    const road = { engine: 'engine-v8', wheels: 'offroad-wheels', battery: 'car-battery', tank: 'fuel-tank', seat: 'bench-seat' };
    const pickup = stats('pickup', road);
    const van = stats('van', road);
    const truck = stats('armored-truck', { ...road, armor: 'armor-plates' });
    expect(pickup.speed).toBeGreaterThan(vehicle('van').handling!.top!);
    expect(van.speed).toBe(vehicle('van').handling!.top);
    expect(truck.speed).toBe(vehicle('armored-truck').handling!.top);
    expect(truck.armor).toBeGreaterThan(vehicle('armored-truck').base.armor!);
    expect(truck.armor).toBeLessThanOrEqual(0.9);
    expect(truck.ram).toBeGreaterThanOrEqual(1);
  });

  it('the trawler’s winch gives its hauls; its crates add to its hold; its parts all fit', () => {
    const t = stats('trawler', {
      hull: 'trawler-hull',
      engine: 'marine-diesel',
      tank: 'trawler-tank',
      cabin: 'wheelhouse',
      winch: 'net-winch',
      crates: 'trawler-hold',
    });
    expect(t.haul).toBe(partOf('net-winch')!.stats.haul);
    expect(t.cargo).toBe((vehicle('trawler').base.cargo ?? 0) + (partOf('trawler-hold')!.stats.cargo ?? 0));
    expect(t.speed).toBeGreaterThan(0);
    expect(t.seats).toBeGreaterThan(0);
  });

  it('under sail the wind sets the pace: all of it running before the wind, under a third into it', () => {
    expect(windShare(0, 0)).toBeCloseTo(1, 5);
    expect(windShare(Math.PI, 0)).toBeCloseTo(0.3, 5);
    expect(windShare(Math.PI / 2, 0)).toBeCloseTo(0.65, 5);
    for (let h = -Math.PI; h <= Math.PI; h += 0.3) {
      expect(windShare(h, 0.7)).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(windShare(h, 0.7)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
});

/** Rook at home with a Garage built, the Vehicles tech known, a van ready. */
function shop() {
  const sim = new Simulation(5);
  const p = registerPlayer(sim, CONTENT, { ...HOME });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.stash!.slots.fill(null);
  inv.backpack.slots.fill(null);
  techOf(sim, CONTENT).add('vehicles');
  const b = registerBuilding(sim, CONTENT, base, inv);
  const g = registerGarage(sim, CONTENT, inv, base, p);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) sim.step();
  };
  for (const k of CONTENT.structures.get(V.garage).cost) inv.stash!.add(k.item, k.count, inv.rules);
  let placed = false;
  for (let r = 3; r < 12 && !placed; r++)
    for (let dx = -r; dx <= r && !placed; dx++)
      for (const dz of [-r, r]) {
        const piece: Piece = { structure: V.garage, x: HOME.x + dx, z: HOME.z + dz, rot: 0 };
        if (placed || b.check(piece) !== null) continue;
        sim.commands.push('build/place', piece);
        step();
        placed = true;
      }
  const van = g.adopt('van', 'Van', {})!;
  const refused: string[] = [];
  sim.events.on('garage/refused', (e) => refused.push(e.reason));
  return { sim, inv, g, van, refused, step };
}

describe('customization (B49): paint, decals and a name', () => {
  it('a coat of paint takes a paint can; the decal goes on with it; asking for what it already has does nothing', () => {
    const s = shop();
    expect(s.g.hasGarage()).toBe(true);
    expect(s.g.checkLook(s.van.uid, 'night', 'flames')).toBe('missing');
    s.inv.stash!.add('paint-can', 1, s.inv.rules);
    expect(s.g.checkLook(s.van.uid, 'night', 'flames')).toBeNull();
    s.sim.commands.push('garage/look', { vehicle: s.van.uid, paint: 'night', decal: 'flames' });
    s.step();
    expect(s.van.look).toEqual({ paint: 'night', decal: 'flames' });
    expect(s.g.paintOf(s.van.uid)).toBe(V.looks!.paints.find((x) => x.id === 'night')!.color);
    expect(s.inv.stash!.count('paint-can')).toBe(0);
    expect(s.g.checkLook(s.van.uid, 'night', 'flames')).toBe('whole');
    expect(s.g.checkLook(s.van.uid, 'no-such-paint', 'none')).not.toBeNull();
    expect(s.g.checkLook(s.van.uid, 'factory', 'skull')).toBe('missing'); // a decal alone still takes the can
  });

  it('a name is free, trimmed to 20 characters and stripped of anything but letters, digits and a few marks', () => {
    const s = shop();
    s.sim.commands.push('garage/name', { vehicle: s.van.uid, name: '  <b>Old Moby!!</b> the long-hauler of Pinewood  ' });
    s.step();
    expect(s.van.name.length).toBeLessThanOrEqual(20);
    expect(s.van.name).not.toMatch(/[<>!/]/);
    expect(s.van.name.startsWith('bOld Moby')).toBe(true);
  });
});

/** Rook beside a ready vehicle of that kind (its best parts, a full tank), at its wheel. */
function aboard(kind: string) {
  const sim = new Simulation(4);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, { ...HOME });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  techOf(sim, CONTENT).add('vehicles');
  registerFishing(sim, CONTENT, p, inv);
  const g = registerGarage(sim, CONTENT, inv, base, p);
  const d = registerDriving(sim, CONTENT, g, inv, base, p);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.ceil(s / SIM_STEP));
  sim.commands.push('vehicle/debugReady', { vehicle: kind });
  step(2);
  const veh = g.vehicles().find((v) => v.vehicle === kind)!;
  sim.commands.push('vehicle/board', { uid: veh.uid });
  step(2);
  return { sim, p, clock, inv, g, d, veh, step, seconds, hold: (on: boolean) => (interact = on) };
}

describe('aboard (B49): the bunk and the net', () => {
  it('in the van, stopped at dusk, holding E sleeps to dawn and heals; by day there’s nothing to hold for', () => {
    const s = aboard('van');
    expect(s.d.driving()).toBe(s.veh.uid);
    s.clock.jumpTo('day');
    s.step();
    expect(s.d.aboard()?.action).toBeNull();
    s.clock.jumpTo('dusk');
    s.step();
    expect(s.d.aboard()?.action).toBe('sleep');
    const combat = getCombat(s.sim, CONTENT);
    combat.Health.hp[s.p.eid] = 20;
    let slept = false;
    s.sim.events.on('vehicle/slept', () => (slept = true));
    s.hold(true);
    s.seconds(A.sleep + 0.3);
    s.hold(false);
    s.step(2);
    expect(slept).toBe(true);
    expect(s.clock.phase()).toBe('dawn');
    expect(combat.Health.hp[s.p.eid]).toBe(combat.Health.max[s.p.eid]);
    expect(s.d.driving()).toBe(s.veh.uid); // still at the wheel
  });

  it('the trawler’s winch hauls fish into the hold by day over deep water, a few times a day, and not at night', () => {
    const s = aboard('trawler');
    expect(s.d.driving()).toBe(s.veh.uid);
    s.clock.jumpTo('day');
    s.step();
    expect(s.d.aboard()?.winch).toBeNull();
    expect(s.d.aboard()?.hauls).toBe(A.winch.daily);
    const nets: number[] = [];
    s.sim.events.on('vehicle/netted', (e) => nets.push(e.count));
    for (let i = 0; i < A.winch.daily; i++) {
      s.hold(true);
      s.seconds(A.winch.hold + 0.3);
      s.hold(false);
      s.step(2);
    }
    expect(nets.length).toBe(A.winch.daily);
    expect(nets.every((n) => n > 0)).toBe(true);
    const caught =
      (s.veh.cargo ?? []).reduce((n, x) => n + (x?.count ?? 0), 0) + s.inv.backpack.slots.reduce((n, x) => n + (x?.count ?? 0), 0);
    expect(caught).toBe(nets.reduce((a, b) => a + b, 0));
    expect(s.d.aboard()?.winch).toBe('done');
    // The winch wore with each haul.
    const winch = s.veh.parts.winch!;
    expect(winch.durability).toBeLessThan(partOf(winch.item)!.durability);
    // A new day: the net goes out again, but not after dark.
    s.clock.jumpTo('night');
    s.clock.jumpTo('dawn');
    s.clock.jumpTo('day');
    s.step();
    expect(s.d.aboard()?.winch).toBeNull();
    s.clock.jumpTo('night');
    s.step();
    expect(s.d.aboard()?.winch).toBe('night');
    expect(s.d.aboard()?.action).toBe('sleep'); // the trawler has a bunk too
  });
});
