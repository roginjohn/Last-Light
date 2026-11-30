import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import type { Vehicle } from '../../src/content/schemas';
import { SIM_STEP } from '../../src/core/fixedStep';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { CollisionWorld } from '../../src/sim/collision';
import { registerCrafting } from '../../src/sim/crafting';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { missingSlots, vehicleStats, type Fitted } from '../../src/sim/garage/stats';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { World } from '../../src/world';

const V = CONTENT.balance.vehicles;
const HOME = CONTENT.bases.get('pinewood-home').home;
const vehicle = (id: string): Vehicle => V.vehicles.find((x) => x.id === id)!;
const partOf = (item: string) => (CONTENT.items.has(item) ? CONTENT.items.get(item).part : undefined);
const whole = (item: string): Fitted => ({ item, durability: partOf(item)!.durability });
const rusty = V.donors.find((d) => d.id === 'rusty')!;

type Cmd = 'garage/install' | 'garage/remove' | 'garage/cancel' | 'garage/start' | 'build/place' | 'craft/queue';

/** Rook at home with the Vehicles tech known; `stock` goes into the stash; `garage` builds one. */
function scene(stock: [string, number][] = [], garage = true) {
  const sim = new Simulation(7);
  const p = registerPlayer(sim, CONTENT, { ...HOME });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.stash!.slots.fill(null);
  inv.backpack.slots.fill(null);
  techOf(sim, CONTENT).add('vehicles');
  const b = registerBuilding(sim, CONTENT, base, inv);
  const craft = registerCrafting(sim, CONTENT, inv, base);
  const g = registerGarage(sim, CONTENT, inv, base, p);
  const refused: string[] = [];
  const events: string[] = [];
  sim.events.on('garage/refused', (e) => refused.push(e.reason));
  sim.events.on('build/refused', (e) => refused.push(e.reason));
  sim.events.on('garage/ready', (e) => events.push(`ready ${e.name}`));
  sim.events.on('garage/stripped', (e) => events.push(`stripped ${e.name}`));
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.ceil(s / SIM_STEP));
  const cmd = <K extends Cmd>(type: K, payload: Parameters<typeof sim.commands.push<K>>[1]) => {
    sim.commands.push(type, payload);
    step();
  };
  const put = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const give = (item: string, n = 1, durability = inv.wearOf(item)) => inv.stash!.add(item, n, inv.rules, durability);
  for (const [item, n] of stock) give(item, n);
  if (garage) {
    for (const k of CONTENT.structures.get(V.garage).cost) give(k.item, k.count);
    const spot = (): Piece => {
      for (let r = 3; r < 12; r++)
        for (let dx = -r; dx <= r; dx++)
          for (const dz of [-r, r]) {
            const piece: Piece = { structure: V.garage, x: HOME.x + dx, z: HOME.z + dz, rot: 0 };
            if (b.check(piece) === null) return piece;
          }
      throw new Error('no room for a garage');
    };
    cmd('build/place', spot());
    expect(g.hasGarage()).toBe(true);
  }
  const total = (item: string) => inv.backpack.count(item) + inv.stash!.count(item);
  return { sim, p, base, inv, craft, g, refused, events, step, seconds, cmd, put, give, total, hold: (on: boolean) => (interact = on) };
}

describe('garage (B34): stats from parts', () => {
  const pickup = vehicle('pickup');
  it('a vehicle’s stats are its own plus its parts’; empty slots add nothing', () => {
    const parts = {
      engine: whole('engine-v6'),
      wheels: whole('offroad-wheels'),
      battery: whole('car-battery'),
      tank: whole('fuel-tank'),
      seat: whole('bench-seat'),
      bed: whole('cargo-bed'),
      ram: whole('ram-bar'),
    };
    const s = vehicleStats(pickup, parts, partOf, V.wornShare);
    expect(s).toMatchObject({ speed: 72, fuel: 2.5, tank: 60, cargo: 24, seats: 3, noise: 40, ram: 1, armor: 0, light: 0 });
    expect(vehicleStats(pickup, {}, partOf, V.wornShare)).toMatchObject({ speed: 0, cargo: 0, seats: 0, noise: 0 });
  });

  it('better parts make a better vehicle; a worn part pulls less (down to wornShare at none left)', () => {
    const rough = vehicleStats(pickup, { engine: whole('engine-i4'), wheels: whole('car-wheels') }, partOf, V.wornShare);
    const good = vehicleStats(pickup, { engine: whole('engine-v8'), wheels: whole('offroad-wheels') }, partOf, V.wornShare);
    expect(good.speed).toBeGreaterThan(rough.speed);
    expect(good.noise).toBeGreaterThan(rough.noise); // the V8 is louder
    const half = vehicleStats(pickup, { engine: { item: 'engine-v6', durability: 45 } }, partOf, V.wornShare);
    expect(half.speed).toBeCloseTo(60 * (V.wornShare + (1 - V.wornShare) * 0.5), 5);
    const dead = vehicleStats(pickup, { engine: { item: 'engine-v6', durability: 0 } }, partOf, V.wornShare);
    expect(dead.speed).toBeCloseTo(60 * V.wornShare, 5);
    expect(dead.fuel).toBe(2.5); // a worn engine is no less thirsty
  });

  it('bicycle: silent, no fuel, slow', () => {
    const bike = vehicle('bicycle');
    const s = vehicleStats(
      bike,
      { wheels: whole('bike-wheels'), drive: whole('bike-chain'), seat: whole('bike-saddle'), rack: whole('bike-rack') },
      partOf,
      V.wornShare,
    );
    expect(s).toMatchObject({ speed: 22, fuel: 0, noise: 0, cargo: 4, seats: 1 });
  });
});

describe('garage (B34): required slots', () => {
  it('a vehicle drives once every required slot is filled; optional slots don’t matter', () => {
    const pickup = vehicle('pickup');
    const required = pickup.slots.filter((s) => s.required).map((s) => s.id);
    expect(required).toEqual(['engine', 'wheels', 'battery', 'tank', 'seat']);
    expect(missingSlots(pickup, {})).toEqual(required);
    const parts: Record<string, Fitted> = { bed: whole('cargo-bed'), ram: whole('ram-bar') };
    expect(missingSlots(pickup, parts)).toEqual(required);
    for (const [slot, item] of [
      ['engine', 'engine-i4'],
      ['wheels', 'car-wheels'],
      ['battery', 'car-battery'],
      ['tank', 'fuel-tank'],
    ] as const)
      parts[slot] = whole(item);
    expect(missingSlots(pickup, parts)).toEqual(['seat']);
    parts.seat = whole('bench-seat');
    expect(missingSlots(pickup, parts)).toEqual([]);
  });

  it('a part only goes in a slot of its kind, on a vehicle it fits, with the slot’s tech known', () => {
    const s = scene([
      ['engine-v6', 1],
      ['bike-wheels', 1],
      ['vehicle-lights', 1],
      ['offroad-wheels', 1],
    ]);
    s.inv.backpack.add(V.strip.tool, 1, s.inv.rules, 100);
    s.put(rusty.x, rusty.z + 2.2);
    s.hold(true);
    s.seconds(V.strip.hold + 0.5);
    s.hold(false);
    const uid = s.g.vehicles()[0]!.uid;
    s.put(HOME.x, HOME.z);
    s.step();
    expect(s.g.checkInstall(uid, 'wheels', 'engine-v6')).toBe('kind');
    expect(s.g.checkInstall(uid, 'wheels', 'bike-wheels')).toBe('fits');
    expect(s.g.checkInstall(uid, 'lights', 'vehicle-lights')).toBe('tech');
    expect(s.g.checkInstall(uid, 'nope', 'engine-v6')).toBe('slot');
    expect(s.g.checkInstall(uid, 'seat', 'bench-seat')).toBe('filled'); // Rusty came with one
    expect(s.g.checkInstall(uid, 'engine', 'engine-i4')).toBe('missing');
    expect(s.g.checkInstall(99, 'engine', 'engine-v6')).toBe('vehicle');
    expect(s.g.checkInstall(uid, 'engine', 'engine-v6')).toBeNull();
    s.put(HOME.x + 120, HOME.z);
    s.step();
    expect(s.g.checkInstall(uid, 'engine', 'engine-v6')).toBe('home'); // lift work starts at home
    s.put(HOME.x, HOME.z);
    s.step();
    s.cmd('garage/install', { vehicle: uid, slot: 'engine', item: 'engine-v6' });
    expect(s.g.checkInstall(uid, 'wheels', 'offroad-wheels')).toBe('busy'); // one job at a time
  });
});

describe('garage (B34): the lift', () => {
  it('fitting takes the part at once and the install time on the lift; its wear goes with it; cancel gives it back', () => {
    const s = scene();
    s.give('bicycle-frame');
    s.give('bike-wheels', 1, 40);
    s.give('bike-wheels', 1, 70); // the better one is used
    s.cmd('garage/start', { frame: 'bicycle-frame' });
    const bike = s.g.vehicles()[0]!;
    expect(bike).toMatchObject({ vehicle: 'bicycle', name: 'Bicycle', parts: {} });
    expect(s.total('bicycle-frame')).toBe(0);
    s.cmd('garage/install', { vehicle: bike.uid, slot: 'wheels', item: 'bike-wheels' });
    expect(s.total('bike-wheels')).toBe(1);
    s.seconds(V.install / 2);
    expect(bike.parts.wheels).toBeUndefined();
    s.seconds(V.install / 2 + 0.2);
    expect(bike.parts.wheels).toEqual({ item: 'bike-wheels', durability: 70 });
    // Cancel: the part goes back with its wear.
    s.give('bike-chain', 1, 33);
    s.cmd('garage/install', { vehicle: bike.uid, slot: 'drive', item: 'bike-chain' });
    expect(s.total('bike-chain')).toBe(0);
    s.cmd('garage/cancel', {});
    expect(s.g.job()).toBeNull();
    const back = s.inv.stash!.slots.find((x) => x?.item === 'bike-chain');
    expect(back?.durability).toBe(33);
  });

  it('taking a part off puts it in the stash with its wear; nowhere to put it, it’s refused', () => {
    const s = scene([['bicycle-frame', 1]]);
    s.give('bike-saddle', 1, 21);
    s.cmd('garage/start', { frame: 'bicycle-frame' });
    const uid = s.g.vehicles()[0]!.uid;
    s.cmd('garage/install', { vehicle: uid, slot: 'seat', item: 'bike-saddle' });
    s.seconds(V.install + 0.2);
    expect(s.g.checkRemove(uid, 'rack')).toBe('empty');
    // Fill every slot of the stash and the backpack: nowhere for the saddle.
    for (const c of [s.inv.stash!, s.inv.backpack]) c.slots.forEach((_, i) => (c.slots[i] = { item: 'stone', count: 1, durability: 0 }));
    expect(s.g.checkRemove(uid, 'seat')).toBe('room');
    s.inv.stash!.slots[3] = null;
    s.cmd('garage/remove', { vehicle: uid, slot: 'seat' });
    s.seconds(V.remove + 0.2);
    expect(s.g.vehicles()[0]!.parts.seat).toBeUndefined();
    expect(s.inv.stash!.slots[3]).toEqual({ item: 'bike-saddle', count: 1, durability: 21 });
  });

  it('no garage, no lift work: nothing starts', () => {
    const s = scene([['bicycle-frame', 1]], false);
    expect(s.g.checkStart('bicycle-frame')).toBe('garage');
    s.cmd('garage/start', { frame: 'bicycle-frame' });
    expect(s.refused).toContain('garage');
    expect(s.g.vehicles()).toHaveLength(0);
    expect(s.g.checkStart('bike-wheels')).toBe('frame');
  });

  it('the bicycle: craft the frame and parts at the garage, start it on the lift, fit them; it’s ready', () => {
    const recipes = ['bicycle-frame', 'bike-wheels', 'bike-chain', 'bike-saddle'];
    const stock = new Map<string, number>();
    for (const r of recipes) for (const k of CONTENT.recipes.get(r).inputs) stock.set(k.item, (stock.get(k.item) ?? 0) + k.count);
    const s = scene([...stock]);
    for (const r of recipes) {
      s.cmd('craft/queue', { recipe: r });
      s.seconds(CONTENT.recipes.get(r).time + 0.2);
    }
    for (const r of recipes) expect(s.total(r), r).toBe(1);
    s.cmd('garage/start', { frame: 'bicycle-frame' });
    const uid = s.g.vehicles()[0]!.uid;
    for (const [slot, item] of [
      ['wheels', 'bike-wheels'],
      ['drive', 'bike-chain'],
      ['seat', 'bike-saddle'],
    ] as const) {
      s.cmd('garage/install', { vehicle: uid, slot, item });
      s.seconds(V.install + 0.2);
    }
    expect(s.g.missing(uid)).toEqual([]);
    expect(s.events).toContain('ready Bicycle');
    expect(s.g.stats(uid)?.speed).toBe(22);
  });
});

describe('garage (B34): restoring a pickup', () => {
  it('Rusty needs the wrench and a garage at home; held long enough, it’s stripped and hauled onto the lift', () => {
    const s = scene([], false);
    s.put(rusty.x, rusty.z + 2.2);
    s.step();
    expect(s.g.donors.near(rusty.x, rusty.z + 2.2)?.id).toBe('rusty');
    expect(s.g.donors.why(rusty.x, rusty.z + 2.2)).toBe('tool');
    s.inv.backpack.add(V.strip.tool, 1, s.inv.rules, 100);
    expect(s.g.donors.why(rusty.x, rusty.z + 2.2)).toBe('garage');
    s.hold(true);
    s.seconds(V.strip.hold + 1);
    expect(s.g.vehicles()).toHaveLength(0); // nothing happens without a garage
    expect(s.g.donors.stripping()).toBe(false);
  });

  it('a scavenged pickup is assembled: strip Rusty, fit the missing parts, it’s ready', () => {
    const s = scene([
      ['engine-i4', 1],
      ['car-wheels', 1],
      ['car-battery', 1],
      ['fuel-tank', 1],
    ]);
    s.inv.backpack.add(V.strip.tool, 1, s.inv.rules, 100);
    s.put(rusty.x, rusty.z + 2.2);
    s.step();
    // Rusty is solid while it stands.
    expect(s.sim.collision.resolve(rusty.x, rusty.z, 0.4, { x: 0, z: 0 })).toBe(true);
    s.hold(true);
    s.seconds(V.strip.hold / 2);
    expect(s.g.donors.stripping()).toBe(true);
    expect(s.g.donors.progress()).toBeGreaterThan(0.4);
    s.seconds(V.strip.hold / 2 + 0.5);
    s.hold(false);
    expect(s.events).toContain('stripped Rusty');
    const veh = s.g.vehicles()[0]!;
    expect(veh).toMatchObject({ vehicle: 'pickup', name: 'Rusty' });
    // It came with a worn bench seat and cargo bed.
    expect(veh.parts.seat).toEqual({ item: 'bench-seat', durability: Math.round(90 * 0.45) });
    expect(Object.keys(veh.parts).sort()).toEqual(['bed', 'seat']);
    expect(s.g.donors.list().find((d) => d.def.id === 'rusty')?.stripped).toBe(true);
    expect(s.g.donors.near(rusty.x, rusty.z + 2.2)).toBeNull(); // only once
    expect(s.sim.collision.resolve(rusty.x, rusty.z, 0.4, { x: 0, z: 0 })).toBe(false);
    // Home, and fit the rest.
    s.put(HOME.x, HOME.z);
    s.step();
    expect(s.g.missing(veh.uid)).toEqual(['engine', 'wheels', 'battery', 'tank']);
    for (const [slot, item] of [
      ['engine', 'engine-i4'],
      ['wheels', 'car-wheels'],
      ['battery', 'car-battery'],
      ['tank', 'fuel-tank'],
    ] as const) {
      s.cmd('garage/install', { vehicle: veh.uid, slot, item });
      s.seconds(V.install + 0.2);
    }
    expect(s.g.missing(veh.uid)).toEqual([]);
    expect(s.events).toContain('ready Rusty');
    expect(s.g.stats(veh.uid)).toMatchObject({ speed: 60, seats: 3, cargo: 24, tank: 60 });
  });

  it('vehicles, parts, the lift’s job and stripped donors survive a save', () => {
    const a = scene([
      ['bicycle-frame', 1],
      ['bike-wheels', 1],
      ['engine-v6', 1],
    ]);
    a.inv.backpack.add(V.strip.tool, 1, a.inv.rules, 100);
    a.put(rusty.x, rusty.z + 2.2);
    a.hold(true);
    a.seconds(V.strip.hold + 0.5);
    a.hold(false);
    a.put(HOME.x, HOME.z);
    a.step();
    a.cmd('garage/start', { frame: 'bicycle-frame' });
    const [truck, bike] = a.g.vehicles();
    a.cmd('garage/install', { vehicle: bike!.uid, slot: 'wheels', item: 'bike-wheels' });
    a.seconds(V.install + 0.2);
    a.cmd('garage/install', { vehicle: truck!.uid, slot: 'engine', item: 'engine-v6' });
    a.seconds(5);
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = scene();
    loadParts(b.sim, data);
    expect(b.g.vehicles()).toEqual(a.g.vehicles());
    expect(b.g.job()).toEqual(a.g.job());
    expect(b.g.donors.list().find((d) => d.def.id === 'rusty')?.stripped).toBe(true);
    expect(b.sim.collision.resolve(rusty.x, rusty.z, 0.4, { x: 0, z: 0 })).toBe(false);
    b.seconds(V.install);
    expect(b.g.vehicles()[0]!.parts.engine?.item).toBe('engine-v6');
  });
});

describe('garage (B34): content', () => {
  it('every required slot has a part to fill it that can be crafted or found', () => {
    const found = new Set(CONTENT.loot.all.flatMap((t) => t.entries.map((e) => e.item)));
    const made = new Set(CONTENT.recipes.all.map((r) => r.output.item));
    for (const veh of V.vehicles) {
      if (veh.frame) expect(made.has(veh.frame) || found.has(veh.frame), veh.frame).toBe(true);
      for (const slot of veh.slots.filter((x) => x.required)) {
        const parts = CONTENT.items.all.filter((i) => i.part?.kind === slot.kind && i.part.fits.includes(veh.id));
        expect(
          parts.some((p) => made.has(p.id) || found.has(p.id)),
          `${veh.id}.${slot.id}`,
        ).toBe(true);
      }
    }
  });

  it('every donor stands on open, dry ground, clear of the map’s props', () => {
    const world = new World(CONTENT);
    const collision = new CollisionWorld();
    const kit = new BuildKit('donor-check');
    for (const d of V.donors) {
      const tile = world.map.tiles.find((t) => d.x >= t.minX && d.x < t.maxX && d.z >= t.minZ && d.z < t.maxZ)!;
      for (const t of world.map.tiles.filter((x) => Math.abs(x.col - tile.col) <= 1 && Math.abs(x.row - tile.row) <= 1))
        collision.addBoxes(tileColliders(kit, world.propsOf(t)).flat());
      expect(world.map.depthAt(d.x, d.z), d.id).toBe(0);
      for (const [dx, dz] of [
        [0, 0],
        [3, 0],
        [-3, 0],
        [0, 2],
        [0, -2],
      ] as const)
        expect(collision.resolve(d.x + dx, d.z + dz, 0.6, { x: 0, z: 0 }), `${d.id} ${dx},${dz}`).toBe(false);
    }
  });
});
