import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { registerBase } from '../../src/sim/base';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { registerInventory } from '../../src/sim/inventory';
import { registerOutposts } from '../../src/sim/outposts';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerShipyard } from '../../src/sim/shipyard';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerDriving } from '../../src/sim/vehicles';
import { registerWater } from '../../src/sim/water';
import { World } from '../../src/world';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const Y = CONTENT.balance.shipyard!;
const V = CONTENT.balance.vehicles;
const BASE = CONTENT.bases.get('pinewood-home');
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const launch = V.water.launches.find((l) => l.id === Y.launch)!;

/** Rook at home with the outposts, the garage, driving and the shipyard; the yard's not claimed. */
function scene(seed = 3) {
  const sim = new Simulation(seed);
  registerWater(sim, CONTENT, waterOf(map));
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  const o = registerOutposts(sim, CONTENT, inv, base, p)!;
  const g = registerGarage(sim, CONTENT, inv, base, p);
  const d = registerDriving(sim, CONTENT, g, inv, base, p);
  const y = registerShipyard(sim, CONTENT, inv, base, p)!;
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
  /** Holds E at the hulk's side long enough to start a stage. */
  const work = () => {
    put(Y.hulk.x, Y.hulk.z - 4);
    interact = true;
    seconds(Y.hold + 0.3);
    interact = false;
    step(2);
  };
  return { sim, p, clock, inv, o, g, d, y, T, step, seconds, put, work };
}
type Scene = ReturnType<typeof scene>;

/** Half of a stage's cost in the backpack, the rest in the yard's stash. */
function stock(s: Scene, i: number) {
  for (const c of Y.stages[i]!.cost) {
    const pack = Math.ceil(c.count / 2);
    s.inv.backpack.add(c.item, pack, s.inv.rules);
    s.o.stash(Y.outpost)!.add(c.item, c.count - pack, s.inv.rules);
  }
}

describe('the shipyard (B49): the place', () => {
  it('stands at Gull Bay: the slipway and the shed are built on the shipyard tile, and the launch is deep enough for the trawler', () => {
    const world = new World(CONTENT);
    const props = world.propsOf(world.map.tileAt(236, 48)!).filter((p) => p.kind === 'slipway' || p.kind === 'boat-shed');
    expect(props.map((p) => p.kind).sort()).toEqual(['boat-shed', 'slipway']);
    const trawler = V.vehicles.find((v) => v.id === Y.vehicle)!;
    expect(map.depthAt(launch.x, launch.z)).toBeGreaterThan(trawler.handling!.draft! + 0.3);
    // The hulk stands on dry ground, within reach of the shore; the yard's outpost camp is dry too.
    expect(map.depthAt(Y.hulk.x, Y.hulk.z)).toBe(0);
    const camp = CONTENT.balance.outposts!.spots.find((s) => s.id === Y.outpost)!;
    expect(map.depthAt(camp.x, camp.z)).toBe(0);
  });
});

describe('the shipyard (B49): a three-day restoration', () => {
  it('needs the yard claimed, Metalworking and the cost; a stage a dawn; the third launches the trawler, moored and ready', () => {
    const s = scene();
    s.step();
    expect(s.y.why()).toBe('claim');
    s.sim.commands.push('outpost/debugClaim', { id: Y.outpost });
    s.step();
    expect(s.y.why()).toBe('tech');
    techOf(s.sim, CONTENT).add(Y.tech);
    expect(s.y.why()).toBe('cost');

    const events: string[] = [];
    s.sim.events.on('shipyard/started', (e) => events.push(`start:${e.stage}`));
    s.sim.events.on('shipyard/stage', (e) => events.push(`done:${e.stage}`));
    let launched = -1;
    s.sim.events.on('shipyard/launched', (e) => (launched = e.uid));
    const day0 = s.clock.day();
    for (let i = 0; i < Y.stages.length; i++) {
      s.clock.jumpTo('day');
      s.step();
      stock(s, i);
      expect(s.y.why()).toBeNull();
      s.work();
      expect(s.y.working()).toBe(true);
      // Paid: the backpack first, the yard's stash for the rest.
      for (const c of Y.stages[i]!.cost) {
        expect(s.inv.backpack.count(c.item)).toBe(0);
        expect(s.o.stash(Y.outpost)!.count(c.item)).toBe(0);
      }
      // Nothing more can start until dawn: the day passes, the stage holds.
      expect(s.y.why()).toBe('working');
      s.clock.jumpTo('night');
      s.step();
      expect(s.y.done()).toBe(i);
      s.clock.jumpTo('dawn');
      s.step();
      expect(s.y.done()).toBe(i + 1);
      expect(s.y.working()).toBe(false);
    }
    expect(events).toEqual(Y.stages.flatMap((st) => [`start:${st.id}`, `done:${st.id}`]));
    expect(s.clock.day() - day0).toBeGreaterThanOrEqual(Y.stages.length - 1); // three dawns: three days at least
    s.step(2);
    expect(s.y.launched()).toBe(true);
    const boat = s.g.vehicles().find((v) => v.uid === launched)!;
    expect(boat.vehicle).toBe(Y.vehicle);
    expect(s.g.missing(boat.uid)).toEqual([]);
    expect(boat.moored).toBe(true);
    expect(Math.hypot(boat.at!.x - launch.x, boat.at!.z - launch.z)).toBeLessThan(0.5);
    // The hulk's collider is gone from the slipway; the boat floats where it was launched.
    expect(s.sim.collision.resolve(Y.hulk.x, Y.hulk.z, 0.3, { x: 0, z: 0 }, true)).toBe(false);
    expect(s.d.car(boat.uid)).not.toBeNull();
  });

  it('a stage begun at dawn waits for the next one; one underway survives a save loaded at dawn', () => {
    const s = scene();
    s.sim.commands.push('outpost/debugClaim', { id: Y.outpost });
    techOf(s.sim, CONTENT).add(Y.tech);
    s.clock.jumpTo('dawn');
    s.step();
    stock(s, 0);
    s.work();
    expect(s.y.working()).toBe(true);
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = scene(9);
    loadParts(t.sim, saved);
    t.step();
    expect(t.y.working()).toBe(true);
    expect(t.y.done()).toBe(0);
    t.clock.jumpTo('dawn');
    t.step();
    expect(t.y.done()).toBe(0); // the same dawn it was begun at
    t.clock.jumpTo('day');
    t.clock.jumpTo('dawn'); // the next day's
    t.step();
    expect(t.y.done()).toBe(1);
  });

  it('without the cost it says what’s short and starts nothing', () => {
    const s = scene();
    s.sim.commands.push('outpost/debugClaim', { id: Y.outpost });
    techOf(s.sim, CONTENT).add(Y.tech);
    let refused = '';
    s.sim.events.on('shipyard/refused', (e) => (refused = e.reason));
    s.work();
    expect(refused).toBe('cost');
    expect(s.y.working()).toBe(false);
  });
});

describe('the trawler (B49): a mobile outpost', () => {
  /** The trawler launched (debug stages), the clock at day, Rook at home. */
  function launched() {
    const s = scene();
    for (let i = 0; i < Y.stages.length; i++) {
      s.sim.commands.push('shipyard/debugStage', {});
      s.step();
    }
    s.step(2);
    s.clock.jumpTo('day');
    s.put(BASE.home.x, BASE.home.z);
    s.step();
    const boat = s.g.vehicles().find((v) => v.vehicle === Y.vehicle)!;
    return { ...s, boat, id: `vehicle-${boat.uid}` };
  }

  it('once it goes, fast travel reaches it: Rook arrives at its wheel; he leaves it at anchor for home', () => {
    const s = launched();
    expect(s.o.mobiles().map((m) => m.id)).toEqual([s.id]);
    expect(s.o.list().some((x) => x.def.id === s.id)).toBe(false); // no camp, no walls: not in the spots
    expect(s.o.travelWhy(s.id)).toBeNull();
    s.sim.commands.push('outpost/travel', { to: s.id });
    s.step(3);
    expect(s.d.driving()).toBe(s.boat.uid);
    expect(s.o.node()).toBe(s.id);
    // At sea he can't step out, but he can travel home: the trawler stays, tied where it lies.
    expect(s.o.travelWhy('home')).toBeNull();
    s.sim.commands.push('outpost/travel', { to: 'home' });
    s.step(3);
    expect(s.d.driving()).toBeNull();
    expect(Math.hypot(s.T.x[s.p.eid]! - BASE.home.x, s.T.z[s.p.eid]! - BASE.home.z)).toBeLessThan(2);
    expect(s.boat.moored).toBe(true);
    expect(Math.hypot(s.boat.at!.x - launch.x, s.boat.at!.z - launch.z)).toBeLessThan(1);
  });

  it('save and load keep it: the outpost where it lies, its hold, the yard done', () => {
    const s = launched();
    s.step(2);
    const at = { x: 250, z: 40, rot: 1 };
    s.boat.at = { ...at };
    s.boat.cargo = [{ item: 'raw-fish', count: 3, durability: 0 }];
    s.step();
    const saved = JSON.parse(JSON.stringify(saveParts(s.sim)));
    const t = scene(11);
    loadParts(t.sim, saved);
    t.step(2);
    const boat = t.g.vehicles().find((v) => v.vehicle === Y.vehicle)!;
    expect(t.o.mobiles()).toEqual([{ id: `vehicle-${boat.uid}`, name: boat.name, x: at.x, z: at.z }]);
    expect(boat.cargo?.[0]).toMatchObject({ item: 'raw-fish', count: 3 });
    expect(t.y.launched()).toBe(true);
    expect(t.y.done()).toBe(Y.stages.length);
    expect(t.y.next()).toBeNull();
  });

  it('a vehicle missing a required part is no outpost', () => {
    const s = launched();
    const hull = s.boat.parts.hull!;
    delete s.boat.parts.hull;
    expect(s.o.mobiles()).toEqual([]);
    s.boat.parts.hull = hull;
    expect(s.o.mobiles().length).toBe(1);
  });
});
