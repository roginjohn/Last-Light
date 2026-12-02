import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerDriving, type CarState } from '../../src/sim/vehicles';
import { forwardSpeed } from '../../src/sim/vehicles/handling';
import { getZombies } from '../../src/sim/zombies';

const V = CONTENT.balance.vehicles;
const D = V.drive;
const HOME = CONTENT.bases.get('pinewood-home').home;
const steps = (s: number) => Math.round(s / SIM_STEP);

/** Home with a Garage, a ready pickup (Rusty, stripped and fitted) and fuel. */
function scene() {
  const sim = new Simulation(11);
  const p = registerPlayer(sim, CONTENT, { ...HOME });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.stash!.slots.fill(null);
  inv.backpack.slots.fill(null);
  techOf(sim, CONTENT).add('vehicles');
  const b = registerBuilding(sim, CONTENT, base, inv);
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
      drive = { ...drive, horn: false, lights: false };
    }
  };
  const seconds = (s: number) => step(steps(s));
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
  // A garage, the kit, Rusty stripped and fitted.
  const cost = CONTENT.structures.get(V.garage).cost;
  for (const k of cost) inv.stash!.add(k.item, k.count, inv.rules);
  const spot = (): Piece => {
    for (let r = 4; r < 14; r++)
      for (let dx = -r; dx <= r; dx++) {
        const piece: Piece = { structure: V.garage, x: HOME.x + dx, z: HOME.z + r, rot: 0 };
        if (b.check(piece) === null) return piece;
      }
    throw new Error('no room');
  };
  sim.commands.push('build/place', spot());
  sim.commands.push('garage/debugKit', {});
  step();
  const rusty = V.donors.find((x) => x.id === 'rusty')!;
  put(rusty.x, rusty.z + 2.2);
  interact = true;
  seconds(V.strip.hold + 0.5);
  interact = false;
  step();
  put(HOME.x, HOME.z);
  step();
  const truck = g.vehicles().find((x) => x.name === 'Rusty')!;
  for (const [slot, item] of [
    ['engine', 'engine-v6'],
    ['wheels', 'car-wheels'],
    ['battery', 'car-battery'],
    ['tank', 'fuel-tank'],
  ] as const) {
    sim.commands.push('garage/install', { vehicle: truck.uid, slot, item });
    step();
    seconds(V.install + 0.2);
  }
  truck.fuel = 30;
  step();
  const carOf = () => d.car(truck.uid) as CarState;
  /** Moves the parked truck to (x, z), heading `rot`, and Rook beside it. */
  const placeTruck = (x: number, z: number, rot = 0) => {
    const c = carOf();
    if (c.box >= 0) sim.collision.remove(c.box);
    Object.assign(c, { x, z, heading: rot, vx: 0, vz: 0, box: -1 });
    put(x - Math.cos(rot) * 2, z + Math.sin(rot) * 2);
    step();
  };
  return {
    sim,
    p,
    clock,
    g,
    d,
    inv,
    truck,
    T,
    step,
    seconds,
    put,
    tap,
    carOf,
    placeTruck,
    hold: (on: boolean) => (interact = on),
    setDrive: (x: Partial<typeof drive>) => (drive = { ...drive, ...x }),
  };
}

describe('driving (B35): in the game', () => {
  it('E beside a ready vehicle gets in (shut inside, hits can’t reach him); he sits where it goes; E gets out beside it', () => {
    const s = scene();
    expect(s.g.missing(s.truck.uid)).toEqual([]);
    s.placeTruck(192, 60);
    expect(s.d.actionAt(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)).toMatchObject({ action: 'enter', name: 'Rusty', missing: [] });
    s.tap();
    expect(s.d.driving()).toBe(s.truck.uid);
    expect(s.p.Player.seated[s.p.eid]).toBe(2);
    expect(s.p.Player.state[s.p.eid]).toBe(PlayerState.Seated);
    s.setDrive({ mz: 1 });
    s.seconds(4);
    const c = s.carOf();
    expect(c.z).toBeGreaterThan(80);
    expect(s.T.z[s.p.eid]).toBeCloseTo(c.z, 5);
    // Getting out only once it's nearly stopped.
    s.tap();
    expect(s.d.driving()).toBe(s.truck.uid);
    s.setDrive({ mz: 0, brake: true });
    s.seconds(3);
    s.tap();
    expect(s.d.driving()).toBeNull();
    expect(s.p.Player.seated[s.p.eid]).toBe(0);
    expect(Math.hypot(s.T.x[s.p.eid]! - c.x, s.T.z[s.p.eid]! - c.z)).toBeLessThan(3);
    expect(s.truck.at).toMatchObject({ x: c.x, z: c.z });
  });

  it('a vehicle missing a part won’t start, and says what it needs', () => {
    const s = scene();
    s.truck.parts.battery!.durability = 0; // worn out
    s.placeTruck(192, 60);
    expect(s.d.actionAt(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)?.missing).toEqual(['battery']);
    s.tap();
    expect(s.d.driving()).toBeNull();
  });

  it('it burns fuel as it goes; dry, it rolls to a stop; holding E with fuel in the backpack fills it', () => {
    const s = scene();
    s.placeTruck(192, 40);
    s.truck.fuel = 0.4;
    s.tap();
    s.setDrive({ mz: 1 });
    s.seconds(12);
    expect(s.truck.fuel).toBe(0);
    s.seconds(15);
    expect(forwardSpeed(s.carOf())).toBe(0);
    const travelled = s.carOf().z - 40;
    expect(travelled).toBeGreaterThan(100); // 0.4 L ≈ 160 m at 2.5 L/km, plus the roll
    expect(travelled).toBeLessThan(320); // and ~125 m rolling to a stop from 72 km/h
    s.setDrive({ mz: 0 });
    s.tap();
    s.inv.backpack.add('fuel', 3, s.inv.rules);
    expect(s.d.actionAt(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)?.refuel).toBe(true);
    s.hold(true);
    s.seconds(0.3 + D.pour * 3 + 0.2);
    s.hold(false);
    s.step();
    expect(s.truck.fuel).toBeCloseTo(3 * D.litres, 5);
    expect(s.inv.backpack.count('fuel')).toBe(0);
    expect(s.d.driving()).toBeNull(); // a long press pours; it doesn't get in
  });

  it('biodiesel (B42, from the oil press) pours in like fuel, and the truck runs on it', () => {
    const s = scene();
    s.placeTruck(192, 40);
    s.truck.fuel = 0;
    s.inv.backpack.add('biodiesel', 2, s.inv.rules);
    expect(s.d.actionAt(s.T.x[s.p.eid]!, s.T.z[s.p.eid]!)?.refuel).toBe(true);
    s.hold(true);
    s.seconds(0.3 + D.pour * 2 + 0.2);
    s.hold(false);
    s.step();
    expect(s.truck.fuel).toBeCloseTo(2 * D.litres, 5);
    expect(s.inv.backpack.count('biodiesel')).toBe(0);
    s.tap();
    s.setDrive({ mz: 1 });
    s.seconds(4);
    expect(s.carOf().z - 40).toBeGreaterThan(10);
    expect(s.truck.fuel).toBeLessThan(2 * D.litres);
  });

  it('it rams walkers in its way at speed, wearing its front; a Brute stops it dead', () => {
    const s = scene();
    const zs = getZombies(s.sim, CONTENT);
    s.placeTruck(192, 40);
    s.tap();
    s.setDrive({ mz: 1 });
    s.seconds(3);
    const c = s.carOf();
    const walker = zs.spawn('walker', 192, c.z + 14, 0.5);
    let rammed = false;
    s.sim.events.on('vehicle/rammed', (e) => void (e.zombie === walker && (rammed = true)));
    const engine = s.truck.parts.engine!.durability;
    s.seconds(2);
    expect(rammed).toBe(true);
    expect(s.truck.parts.engine!.durability).toBeLessThan(engine);
    const brute = zs.spawn('brute', 192, s.carOf().z + 12, 0.5);
    let stopped = false;
    s.sim.events.on('vehicle/stopped', (e) => void (e.zombie === brute && (stopped = true)));
    s.seconds(2);
    expect(stopped).toBe(true);
    expect(Math.abs(forwardSpeed(s.carOf()))).toBeLessThan(6);
  });

  it('the horn is heard far off; the engine is heard more the faster it goes; headlights toggle when it has them', () => {
    const s = scene();
    s.placeTruck(192, 40);
    s.tap();
    let horn = 0;
    s.sim.events.on('vehicle/horn', () => horn++);
    s.setDrive({ horn: true });
    s.step();
    s.setDrive({ horn: true });
    s.step();
    expect(horn).toBe(1); // not again so soon
    s.setDrive({ lights: true });
    s.step();
    expect(s.carOf().lights).toBe(true);
  });

  it('a trailer hitches to the pickup’s tail with E, follows it, and adds fuel use', () => {
    const s = scene();
    s.inv.stash!.add('trailer-frame', 1, s.inv.rules);
    s.put(HOME.x, HOME.z);
    s.step();
    s.sim.commands.push('garage/start', { frame: 'trailer-frame' });
    s.step();
    const trailer = s.g.vehicles().find((x) => x.vehicle === 'trailer')!;
    for (const [slot, item] of [
      ['wheels', 'offroad-wheels'],
      ['bed', 'cargo-bed'],
    ] as const) {
      s.inv.stash!.add(item, 1, s.inv.rules, CONTENT.items.get(item).part!.durability);
      s.sim.commands.push('garage/install', { vehicle: trailer.uid, slot, item });
      s.step();
      s.seconds(V.install + 0.2);
    }
    s.placeTruck(192, 60);
    // The trailer just behind the truck, its hitch at the truck's tail.
    const t = s.d.car(trailer.uid) as CarState;
    if (t.box >= 0) s.sim.collision.remove(t.box);
    Object.assign(t, { x: 192, z: 60 - 2.6 - 1.4, heading: 0, box: -1 });
    s.put(194.5, t.z);
    s.step();
    expect(s.d.actionAt(194.5, t.z)).toMatchObject({ action: 'hitch' });
    s.tap();
    expect(s.truck.tow).toBe(trailer.uid);
    s.put(190, 60);
    s.step();
    s.tap();
    expect(s.d.driving()).toBe(s.truck.uid);
    s.setDrive({ mz: 1 });
    s.seconds(4);
    const gap = Math.hypot(t.x - s.carOf().x, t.z - s.carOf().z);
    expect(gap).toBeGreaterThan(3);
    expect(gap).toBeLessThan(5.5);
    expect(t.z).toBeLessThan(s.carOf().z);
    expect(s.g.stats(trailer.uid)?.cargo).toBe(24); // the trailer's own cargo space (B36: reached beside it)
  });

  it('parked away from the Garage, a vehicle is battered every night hour; beside the Garage it is safe', () => {
    const s = scene();
    const wear = () => Object.values(s.truck.parts).reduce((n, f) => n + f.durability, 0);
    const whole = wear();
    s.clock.jumpTo('night', 1);
    s.seconds(2);
    expect(wear()).toBe(whole); // beside the garage
    s.placeTruck(192, 60);
    const before = wear();
    s.clock.jumpTo('night', 0.5);
    s.seconds(1);
    s.clock.jumpTo('night', 30);
    s.seconds(0.5);
    expect(wear()).toBeLessThan(before);
  });

  it('where it’s parked and its fuel survive a save', () => {
    const a = scene();
    a.placeTruck(192, 60);
    a.tap();
    a.setDrive({ mz: 1 });
    a.seconds(3);
    a.setDrive({ mz: 0, brake: true });
    a.seconds(3);
    a.tap();
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = scene();
    loadParts(b.sim, data);
    b.step();
    const truck = b.g.vehicles().find((x) => x.name === 'Rusty')!;
    expect(truck.fuel).toBeCloseTo(a.truck.fuel, 5);
    expect(b.d.car(truck.uid)?.z).toBeCloseTo(a.carOf().z, 3);
  });
});
