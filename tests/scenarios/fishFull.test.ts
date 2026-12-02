import { describe, expect, it } from 'vitest';
import { CONTENT, type Content } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { Rng } from '../../src/core/rng';
import { registerFishing } from '../../src/sim/fishing';
import { seatFishing } from '../../src/sim/fishing/seat';
import { canBite, gearCatch, rollBite, startFight, type BiteCtx, type Water } from '../../src/sim/fishing/line';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerWater } from '../../src/sim/water';
import { WorldMap } from '../../src/world/map';
import { waterOf } from '../../src/world/water';

const R = CONTENT.balance.fishing;
const map = new WorldMap(CONTENT.maps.get('pinewood'));
const pier = map.def.water.piers[0]!;
const WATERS: Water[] = ['lake', 'river', 'sea', 'marsh', 'flood'];
const plain: BiteCtx = { dawnDusk: false, night: false, bait: true, lure: false, boat: false, quick: false };

/** How often each species bites in `water` under `c` (junk off), over n rolls. */
const tally = (water: Water, c: BiteCtx, n = 3000) => {
  const rules = { ...R, junk: 0 };
  const rng = new Rng(`tally|${water}`);
  const out = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const b = rollBite(rules, rng, water, c);
    if (b.kind === 'fish') out.set(b.species.id, (out.get(b.species.id) ?? 0) + 1);
  }
  return out;
};
/** The cast that a species needs (its own rules met). */
const ctxFor = (s: (typeof R.species)[number]): BiteCtx => ({
  dawnDusk: !!s.rare,
  night: s.when === 'night',
  bait: true,
  lure: !!s.lure,
  boat: !!s.boat,
  quick: false,
});

describe('full fishing (B43): species availability rules', () => {
  it('rare ones at dawn or dusk with bait; night and day ones by the hour; predators on a lure; deep-sea ones from a boat', () => {
    const sp = (id: string) => R.species.find((s) => s.id === id)!;
    expect(canBite(sp('golden-carp'), plain)).toBe(false);
    expect(canBite(sp('golden-carp'), { ...plain, dawnDusk: true })).toBe(true);
    expect(canBite(sp('golden-carp'), { ...plain, dawnDusk: true, quick: true })).toBe(false);
    expect(canBite(sp('eel'), plain)).toBe(false);
    expect(canBite(sp('eel'), { ...plain, night: true })).toBe(true);
    expect(canBite(sp('catfish'), plain)).toBe(false); // GAME_PLAN §12: catfish at night
    expect(canBite(sp('grayling'), { ...plain, night: true })).toBe(false);
    expect(canBite(sp('pike'), plain)).toBe(false);
    expect(canBite(sp('pike'), { ...plain, lure: true })).toBe(true);
    expect(canBite(sp('cod'), plain)).toBe(false);
    expect(canBite(sp('cod'), { ...plain, boat: true })).toBe(true);
    expect(canBite(sp('halibut'), { ...plain, boat: true })).toBe(false); // a lure too
    expect(canBite(sp('halibut'), { ...plain, boat: true, lure: true })).toBe(true);
  });

  it('every species is catchable as designed: in its waters, under its own conditions, it bites', () => {
    for (const s of R.species) for (const w of s.water) expect(tally(w, ctxFor(s)).get(s.id) ?? 0, `${s.id} in ${w}`).toBeGreaterThan(0);
  });

  it('and never outside them: no night fish by day, no predator without a lure, no deep-sea fish from the shore', () => {
    for (const w of WATERS) {
      const day = tally(w, plain);
      for (const id of day.keys()) {
        const s = R.species.find((x) => x.id === id)!;
        expect(s.when, `${id} by day`).not.toBe('night');
        expect(s.lure, `${id} without a lure`).toBeFalsy();
        expect(s.boat, `${id} from the shore`).toBeFalsy();
        expect(s.rare, `${id} at midday`).toBeFalsy();
      }
    }
  });

  it('every water has something biting at any hour with plain bait (no empty waters)', () => {
    for (const w of WATERS)
      for (const night of [false, true]) expect(tally(w, { ...plain, night }, 200).size, `${w} night=${night}`).toBeGreaterThan(0);
  });

  it('about two dozen catches in all, as the plan says (species and junk)', () => {
    expect(R.species.length).toBeGreaterThanOrEqual(16);
    expect(R.species.length + R.junkTable.length).toBeGreaterThanOrEqual(22);
  });

  it('a better rod widens the sweet spot; traps, the net and the spear each take their own species', () => {
    const s = R.species[0]!;
    const plainRod = startFight(R, s, false, 0);
    const carbon = startFight(R, s, false, R.rods[0]!.sweet);
    expect(carbon.hi - carbon.lo).toBeGreaterThan(plainRod.hi - plainRod.lo);
    const rng = new Rng(1);
    for (const gear of ['trap', 'net', 'spear'] as const)
      for (let i = 0; i < 50; i++) {
        const got = gearCatch(R, rng, 'lake', gear, false);
        if (got) expect(got[gear], `${got.id} by ${gear}`).toBe(true);
      }
  });
});

/** Rook on the Mirror Lake pier with a rod, the clock at midday, the water and fishing. */
function pierScene(content: Content = CONTENT, seed = 5) {
  const sim = new Simulation(seed);
  registerWater(sim, content, waterOf(map));
  const p = registerPlayer(sim, content, { x: pier.x + pier.len / 2 - 0.6, z: pier.z });
  const clock = registerClock(sim, content);
  clock.jumpTo('day', 300, 1);
  const inv = registerInventory(sim, content, p, { stash: true });
  inv.backpack.slots.fill(null);
  const f = registerFishing(sim, content, p, inv);
  const T = sim.c.Transform;
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const at = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  /** Uses an item from the backpack (the inventory's Use button). */
  const use = (item: string) => {
    const slot = inv.backpack.slots.findIndex((s) => s?.item === item);
    sim.events.emit('inventory/use', { item, from: 'backpack', slot });
    step();
  };
  const events: string[] = [];
  for (const k of ['fishing/trap', 'fishing/net', 'fishing/speared', 'fishing/caught', 'fishing/lore'] as const)
    sim.events.on(k, (e) => events.push(`${k}:${JSON.stringify(e)}`));
  return { sim, p, clock, inv, f, step, seconds, at, use, events, hold: (on: boolean) => (interact = on) };
}

describe('full fishing (B43): the gear', () => {
  it('a fish trap is set at the shore from the inventory, fills each dawn, and E empties it (and takes an empty one back up)', () => {
    const g = pierScene();
    g.inv.backpack.add('fish-trap', 1, g.inv.rules);
    g.use('fish-trap');
    expect(g.f.gear.traps()).toHaveLength(1);
    expect(g.inv.backpack.count('fish-trap')).toBe(0);
    for (let d = 2; d < 6; d++) {
      g.clock.jumpTo('dawn', 5, d);
      g.step();
    }
    const caught = g.f.gear.traps()[0]!.catch.length;
    expect(caught).toBeGreaterThan(0);
    expect(caught).toBeLessThanOrEqual(R.trap.hold);
    g.hold(true);
    g.step();
    g.hold(false);
    g.step();
    expect(g.f.gear.traps()[0]!.catch).toHaveLength(0);
    expect(g.inv.backpack.count('raw-fish')).toBeGreaterThan(0);
    g.hold(true);
    g.step();
    g.hold(false);
    g.step();
    expect(g.f.gear.traps()).toHaveLength(0);
    expect(g.inv.backpack.count('fish-trap')).toBe(1);
  });

  it('the cast net, thrown from the pier, brings up a few small fish; on dry land it can’t be thrown', () => {
    const g = pierScene();
    g.inv.backpack.add('cast-net', 1, g.inv.rules);
    g.use('cast-net');
    g.seconds(R.net.time + 0.2);
    const net = g.events.find((e) => e.startsWith('fishing/net'))!;
    expect(net).toContain('"refused":false');
    expect(g.inv.backpack.count('raw-fish')).toBeGreaterThan(0);
    g.at(30, 0);
    g.step();
    g.use('cast-net');
    expect(g.events.at(-1)).toContain('"refused":true');
  });

  it('the spear, standing in the shallows, holding E: a strike now and then, silently', () => {
    const g = pierScene();
    g.inv.backpack.add('fish-spear', 1, g.inv.rules);
    // Find a wading spot near the pier.
    const w = g.sim.water!;
    let spot: { x: number; z: number } | null = null;
    for (let r = 2; r < 40 && !spot; r += 0.5)
      for (let a = 0; a < 32 && !spot; a++) {
        const x = pier.x + Math.sin((a / 32) * Math.PI * 2) * r,
          z = pier.z + Math.cos((a / 32) * Math.PI * 2) * r;
        const d = w.depth(x, z);
        if (d >= R.spear.minDepth + 0.05 && d < w.swim - 0.05) spot = { x, z };
      }
    expect(spot).not.toBeNull();
    g.at(spot!.x, spot!.z);
    g.step();
    expect(g.f.gear.spear().ready).toBe(true);
    g.hold(true);
    g.seconds(R.spear.hold * 8 + 0.5);
    g.hold(false);
    const strikes = g.events.filter((e) => e.startsWith('fishing/speared'));
    expect(strikes.length).toBeGreaterThanOrEqual(6);
    expect(strikes.some((e) => e.includes('"hit":true'))).toBe(true);
    expect(g.f.state()).toBe('idle'); // the rod never cast
  });

  it('a message in a bottle reveals the next lore note; traps and lore are saved', () => {
    const bottle = R.junkTable.find((j) => j.lore)!;
    const content = { ...CONTENT, balance: { ...CONTENT.balance, fishing: { ...R, junk: 1, junkTable: [bottle] } } } as Content;
    const g = pierScene(content);
    g.inv.backpack.add('improvised-rod', 1, g.inv.rules);
    g.inv.backpack.add('fish-trap', 1, g.inv.rules);
    g.use('fish-trap');
    g.hold(true);
    g.step();
    g.hold(false); // E with a trap beside him empties it (it's empty: takes it back)
    g.step();
    g.use('fish-trap');
    expect(g.f.gear.traps()).toHaveLength(1);
    g.at(pier.x + pier.len / 2 - 0.6 - R.trap.reach - 1, pier.z); // off the trap
    g.step();
    g.hold(true);
    g.step();
    g.hold(false);
    for (let t = 0; t < Math.round((R.wait[1] + R.cast + 2) / SIM_STEP) && g.f.state() !== 'bite'; t++) g.step();
    g.sim.commands.push('fishing/debugHook', {});
    g.step();
    g.hold(true);
    g.seconds(20);
    g.hold(false);
    expect(g.f.lore()).toEqual([R.lore[0]!.id]);
    expect(g.events.some((e) => e.startsWith('fishing/lore'))).toBe(true);
    const saved = JSON.parse(JSON.stringify(saveParts(g.sim)));
    const t = pierScene(content);
    loadParts(t.sim, saved);
    expect(t.f.lore()).toEqual([R.lore[0]!.id]);
    expect(t.f.gear.traps()).toHaveLength(1);
  });

  it('from a boat out on deep water (seated), E casts instead of getting out; the boat drifting off takes the line', () => {
    const g = pierScene();
    g.inv.backpack.add('improvised-rod', 1, g.inv.rules);
    const w = g.sim.water!;
    let deep: { x: number; z: number } | null = null;
    for (let r = 4; r < 60 && !deep; r += 1)
      for (let a = 0; a < 24 && !deep; a++) {
        const x = pier.x + Math.sin((a / 24) * Math.PI * 2) * r,
          z = pier.z + Math.cos((a / 24) * Math.PI * 2) * r;
        if (w.depth(x, z) >= w.swim + 0.5) deep = { x, z };
      }
    expect(deep).not.toBeNull();
    g.at(deep!.x, deep!.z);
    g.p.Player.seated[g.p.eid] = 1; // in a boat's seat
    g.step();
    expect(seatFishing(g.sim)).toBe(true);
    g.hold(true);
    g.step();
    g.hold(false);
    g.step();
    expect(g.f.state()).not.toBe('idle');
    g.at(deep!.x + 2, deep!.z);
    g.step(2);
    expect(g.f.state()).toBe('idle');
    // Not seated (swimming there): no fishing.
    g.p.Player.seated[g.p.eid] = 0;
    g.step();
    expect(seatFishing(g.sim)).toBe(false);
  });
});
