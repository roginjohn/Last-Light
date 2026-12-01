import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { garageView } from '../../src/features/views/garageView';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import { techOf } from '../../src/sim/crafting/tech';
import { registerGarage } from '../../src/sim/garage';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

/** A real garage at home with a bicycle on the lift and some parts in the stash. */
function setup() {
  const sim = new Simulation(3);
  const home = CONTENT.bases.get('pinewood-home').home;
  const p = registerPlayer(sim, CONTENT, { ...home });
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  techOf(sim, CONTENT).add('vehicles');
  registerBuilding(sim, CONTENT, base, inv);
  const g = registerGarage(sim, CONTENT, inv, base, p);
  sim.commands.push('build/debugPlace', { structure: 'garage', x: home.x, z: home.z + 9, rot: 0 });
  sim.step();
  inv.stash!.slots.fill(null);
  for (const [item, wear] of [
    ['bicycle-frame', 0],
    ['bike-wheels', 30],
    ['bike-saddle', 60],
  ] as const)
    inv.stash!.add(item, 1, inv.rules, wear);
  return { sim, g, inv, p };
}

describe('Garage tab view (B34, mockup 25)', () => {
  it('no vehicle yet: how to get one, and a frame on hand offers to start one', () => {
    const { g } = setup();
    const v = garageView(CONTENT, g);
    expect(v.vehicles).toEqual([]);
    expect(v.empty).toContain('Craft a bicycle frame');
    expect(v.starts).toEqual([{ frame: 'bicycle-frame', label: 'Start a bicycle on the lift', reason: null }]);
  });

  it('a vehicle’s slots, stats and what it needs; a slot lists the parts on hand with their quality and wear', () => {
    const { sim, g } = setup();
    sim.commands.push('garage/start', { frame: 'bicycle-frame' });
    sim.step();
    const v = garageView(CONTENT, g);
    const bike = v.vehicles[0]!;
    expect(bike.title).toBe('Bicycle · 0 / 4 parts');
    expect(bike.status).toBe('Needs: Wheels, Chain and pedals, Saddle.');
    expect(bike.stats.map((s) => s.label)).toEqual(['Top speed', 'Cargo', 'Engine noise', 'Seats']);
    const wheels = bike.slots.find((s) => s.id === 'wheels')!;
    expect(wheels).toMatchObject({ part: null, required: true, detail: 'Needed to drive' });
    expect(wheels.choices).toEqual([
      { item: 'bike-wheels', name: 'Bike wheels', quality: 2, wear: 30 / 80, count: 1, detail: '+16 km/h', reason: null },
    ]);
    expect(bike.slots.find((s) => s.id === 'drive')!.choices).toEqual([]);
  });

  it('a fitted part shows its quality and wear; the lift’s job shows its time left, and the lift is busy meanwhile', () => {
    const { sim, g } = setup();
    sim.commands.push('garage/start', { frame: 'bicycle-frame' });
    sim.step();
    const uid = g.vehicles()[0]!.uid;
    sim.commands.push('garage/install', { vehicle: uid, slot: 'seat', item: 'bike-saddle' });
    for (let i = 0; i < 20 * (CONTENT.balance.vehicles.install + 1); i++) sim.step();
    sim.commands.push('garage/install', { vehicle: uid, slot: 'wheels', item: 'bike-wheels' });
    sim.step();
    const v = garageView(CONTENT, g);
    expect(v.job?.label).toMatch(/^Fitting the wheels · \d+ s$/);
    const seat = v.vehicles[0]!.slots.find((s) => s.id === 'seat')!;
    expect(seat).toMatchObject({ part: 'Saddle', quality: 1, wear: 1, detail: 'rough · 100%', removeReason: 'Lift busy' });
    expect(v.vehicles[0]!.slots.find((s) => s.id === 'wheels')!.working).toBeGreaterThan(0);
  });

  it('a slot whose tech isn’t known says what it needs', () => {
    const { sim, g, inv, p } = setup();
    inv.backpack.add('wrench', 1, inv.rules, 100);
    const rusty = CONTENT.balance.vehicles.donors[0]!;
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = rusty.x;
    T.z[p.eid] = T.pz[p.eid] = rusty.z + 2.2;
    for (let i = 0; i < 20 * (CONTENT.balance.vehicles.strip.hold + 1); i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: true });
      sim.step();
    }
    const truck = garageView(CONTENT, g).vehicles[0]!;
    expect(truck.title).toBe('Pickup "Rusty" · 2 / 9 parts');
    expect(truck.slots.find((s) => s.id === 'lights')).toMatchObject({ locked: true, detail: 'needs wiring' });
  });
});
