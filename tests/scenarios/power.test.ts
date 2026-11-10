import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getPerception } from '../../src/sim/ai/senses';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerPower } from '../../src/sim/power';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerClock } from '../../src/sim/time';
import { registerTraps } from '../../src/sim/traps';
import { getZombies } from '../../src/sim/zombies';

/** Rook at home with a base, the clock, stealth (perception), power and traps; no night director. */
function game() {
  const sim = new Simulation(5);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  registerStealth(sim, CONTENT, p, inv);
  const power = registerPower(sim, CONTENT, base, inv, p);
  const traps = registerTraps(sim, CONTENT, base, inv, p);
  const ctx = { events: sim.events } as SimContext;
  /** Puts a piece down directly (build mode's checks and costs are tested in build.test). */
  const put = (id: string, x: number, z: number, rot: 0 | 1 = 0) => base.edit.add(ctx, CONTENT.structures.get(id), x, z, rot);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const hold = (on: boolean) => (interact = on);
  const at = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const fill = (wall: number) => {
    at(base.walls.box[wall]!.x, base.walls.box[wall]!.z + 1.2);
    inv.backpack.add('fuel', 20, inv.rules);
    hold(true);
    step(Math.ceil((CONTENT.balance.power.pourTime * CONTENT.balance.power.tank) / SIM_STEP) + 10);
    hold(false);
    at(30, 0);
  };
  return { sim, p, clock, base, inv, power, traps, put, step, hold, at, fill };
}

const seconds = (s: number, dt = SIM_STEP) => Math.round(s / dt);

describe('power (B23): the graph', () => {
  it('wires pieces within cable range into networks, one cable per joined piece; a demolished link splits them', () => {
    const g = game();
    const gen = g.put('generator', 30, 9);
    const a = g.put('floodlight', 38, 9);
    const b = g.put('floodlight', 46, 9); // 8 m from a, 16 m from the generator: wired through a
    const far = g.put('floodlight', 30, -14); // 23 m away: its own network
    g.step();
    const nets = g.power.networks().map((n) => [...n].sort((x, y) => x - y));
    expect(nets).toEqual([[gen, a, b], [far]]);
    expect(g.power.cables()).toHaveLength(2);
    g.base.edit.remove({ events: g.sim.events } as SimContext, a);
    g.step();
    expect(g.power.networks()).toHaveLength(3);
  });
});

describe('power (B23): the load budget', () => {
  it('a fuelled generator lights what it can carry at night, burns fuel and is heard; lights stay off by day', () => {
    const g = game();
    const gen = g.put('generator', 30, 9);
    const lights = [g.put('floodlight', 36, 9), g.put('floodlight', 24, 9), g.put('floodlight', 30, 15)];
    g.step();
    g.fill(gen);
    expect(g.power.fuel(gen)).toBe(CONTENT.balance.power.tank);
    g.step(5);
    expect(g.power.summary().lit).toBe(0); // day: lights off, generator idle
    expect(g.power.summary().running).toBe(false);
    g.clock.jumpTo('night', 200);
    g.step(2);
    // 400 W carries two 150 W floodlights, not three: the last built goes dark.
    expect(lights.map((l) => g.power.lit(l))).toEqual([true, true, false]);
    expect(g.power.summary().running).toBe(true);
    const before = g.power.fuel(gen);
    g.step(seconds(10, SIM_STEP));
    expect(g.power.fuel(gen)).toBeLessThan(before);
    expect(g.power.fuel(gen)).toBeCloseTo(before - 10 * CONTENT.balance.power.burn * 1, 1);
  });

  it('the generator running dry puts the lights out; a charged battery bank carries them on', () => {
    const g = game();
    const gen = g.put('generator', 30, 9);
    const light = g.put('floodlight', 36, 9);
    const dry: number[] = [];
    g.sim.events.on('power/dry', (e) => dry.push(e.wall));
    g.step();
    g.at(30, 10.2);
    g.inv.backpack.add('fuel', 1, g.inv.rules);
    g.hold(true);
    g.step(seconds(CONTENT.balance.power.pourTime + 0.2, SIM_STEP));
    g.hold(false);
    expect(g.power.fuel(gen)).toBe(1);
    g.clock.jumpTo('night', 250);
    g.step();
    expect(g.power.lit(light)).toBe(true);
    // One unit at 0.3–0.375 of the burn rate lasts about a minute.
    g.step(seconds(90, SIM_STEP));
    expect(dry).toEqual([gen]);
    expect(g.power.lit(light)).toBe(false);
    // A battery bank charged in the day takes over.
    const bat = g.put('battery-bank', 24, 9);
    g.step();
    expect(g.power.lit(light)).toBe(false); // empty
    const solar = g.put('solar-panel', 30, 15);
    g.clock.jumpTo('day', 300);
    g.step(seconds(60, SIM_STEP));
    expect(g.power.charge(bat)).toBeGreaterThan(5000);
    g.clock.jumpTo('night', 250);
    g.step(2);
    expect(g.power.lit(light)).toBe(true);
    expect(g.power.summary().running).toBe(false);
    expect(solar).toBeGreaterThan(0);
  });

  it('lit ground slows zombies in it and shows Rook at full range; dark ground does not', () => {
    const g = game();
    const gen = g.put('generator', 30, 9);
    g.put('floodlight', 36, 9);
    g.step();
    g.fill(gen);
    g.clock.jumpTo('night', 200);
    g.step(2);
    const p = getPerception(g.sim);
    expect(p.slowAt(37, 11)).toBe(CONTENT.balance.power.lightSlow);
    expect(p.slowAt(50, 30)).toBe(1);
    expect(p.visibility(37, 11)).toBe(1);
    expect(p.visibility(50, 30)).toBe(CONTENT.balance.stealth.darkness.night);
  });

  it('the rating counts lights that will light tonight (fuel or charge in their network)', () => {
    const g = game();
    const gen = g.put('generator', 30, 9);
    g.put('floodlight', 36, 9);
    g.step();
    const without = g.base.rating();
    g.fill(gen);
    expect(g.base.rating()).toBe(without + CONTENT.balance.power.ratingPerLight);
  });
});

describe('traps (B23)', () => {
  const zombie = (g: ReturnType<typeof game>, x: number, z: number) => getZombies(g.sim, CONTENT).spawn('walker', x, z, 1);
  const place = (g: ReturnType<typeof game>, e: number, x: number, z: number) => {
    const T = g.sim.c.Transform;
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
  };

  it('a spike strip hurts each zombie crossing it once per crossing, spends its uses, and is rearmed with nails', () => {
    const g = game();
    const strip = g.put('spike-strip', 30, 12);
    const hits: number[] = [];
    g.sim.events.on('traps/hit', (e) => hits.push(e.damage));
    const spent: number[] = [];
    g.sim.events.on('traps/spent', (e) => spent.push(e.wall));
    const uses = CONTENT.structures.get('spike-strip').trap!.uses;
    const combat = getCombat(g.sim, CONTENT);
    for (let i = 0; i < uses; i++) {
      const e = zombie(g, 30, 16);
      g.step();
      place(g, e, 30, 12);
      g.step(3);
      place(g, e, 30, 16); // off again
      g.step();
      expect(combat.isDead(e) || hits.length === i + 1).toBe(true);
    }
    expect(hits).toHaveLength(uses);
    expect(spent).toEqual([strip]);
    expect(g.traps.uses(strip)).toBe(0);
    // Spent: nothing happens now.
    const e = zombie(g, 30, 16);
    g.step();
    place(g, e, 30, 12);
    g.step(3);
    expect(hits).toHaveLength(uses);
    place(g, e, 30, 16); // (a zombie still on it would set it off again at once)
    // Rearm: hold E beside it with the nails.
    const nails = g.inv.backpack.count('nails');
    g.at(30, 13.2);
    g.hold(true);
    g.step(seconds(CONTENT.balance.power.rearmTime + 0.2, SIM_STEP));
    g.hold(false);
    expect(g.traps.uses(strip)).toBe(uses);
    expect(g.inv.backpack.count('nails')).toBe(nails - 4);
  });

  it('barbed wire slows zombies in it and hurts them while they wade; a tripwire rings once', () => {
    const g = game();
    g.put('barbed-wire', 30, 12);
    const wire = g.put('tripwire', 40, 12);
    const alarms: number[] = [];
    g.sim.events.on('traps/alarm', (e) => alarms.push(e.wall));
    g.step();
    const p = getPerception(g.sim);
    expect(p.slowAt(30, 12)).toBe(CONTENT.structures.get('barbed-wire').trap!.slow);
    expect(p.slowAt(30, 16)).toBe(1);
    const e = zombie(g, 30, 16);
    g.step();
    const combat = getCombat(g.sim, CONTENT);
    const hp = combat.Health.hp[e]!;
    place(g, e, 30, 12);
    g.step(seconds(2, SIM_STEP));
    // About 2 s at the wire's damage per second.
    expect(hp - combat.Health.hp[e]!).toBeCloseTo(2 * CONTENT.structures.get('barbed-wire').trap!.damage, 0);
    place(g, e, 40, 12);
    g.step(3);
    place(g, e, 40, 16);
    g.step();
    place(g, e, 40, 12);
    g.step(3);
    expect(alarms).toEqual([wire]);
    expect(g.traps.count()).toEqual({ total: 2, armed: 1 });
  });
});

describe('the Brute (B23)', () => {
  /** Hunters (night waves) spawned east of the base; Rook at home inside the walls. */
  const attack = (g: ReturnType<typeof game>, zombie: string, n: number, x = 46, z = 0) => {
    const zs = getZombies(g.sim, CONTENT);
    return Array.from({ length: n }, (_, i) => {
      const e = zs.spawn(zombie, x + (i % 3), z + Math.floor(i / 3) - 1, 2);
      zs.brain.alert(e);
      return e;
    });
  };
  const gate = (g: ReturnType<typeof game>) => g.base.walls.gate.findIndex((x, i) => x === 1 && g.base.walls.exists[i] === 1);

  it('goes round to the gate and batters it, where a walker batters the wall in its way', () => {
    const g = game();
    g.clock.jumpTo('night', 250);
    const hits = new Map<number, Set<number>>();
    g.sim.events.on('ai/wallHit', (h) => hits.set(h.eid, (hits.get(h.eid) ?? new Set()).add(h.wall)));
    const targets: number[] = [];
    g.sim.events.on('ai/gateTarget', (e) => targets.push(e.wall));
    const [brute] = attack(g, 'brute', 1);
    const [walker] = attack(g, 'walker', 1, 46, 2);
    g.step(seconds(60));
    const gi = gate(g);
    expect(targets).toEqual([gi]);
    expect([...(hits.get(brute!) ?? [])]).toEqual([gi]); // the gate (on the far side), nothing else
    expect(hits.get(walker!)?.has(gi) ?? false).toBe(false); // the walker hit the east wall
    expect(hits.get(walker!)?.size ?? 0).toBeGreaterThan(0);
  });

  it('goes for Rook instead when he is close and in sight', () => {
    const g = game();
    g.clock.jumpTo('night', 250);
    g.at(44, 8); // outside, near the Brute
    const targets: number[] = [];
    g.sim.events.on('ai/gateTarget', (e) => targets.push(e.wall));
    attack(g, 'brute', 1, 46, 8);
    g.step(seconds(3));
    expect(targets).toEqual([]);
  });
});

describe('losing the generator matters (B23)', () => {
  /** Ten walkers attack the east wall at night; returns the seconds until the first breach. */
  const night = (fuelled: boolean): number => {
    const g = game();
    // Lights covering the east wall and its approach, wired to a generator beside them.
    const gen = g.put('generator', 40, 9);
    g.put('floodlight', 39, 1);
    g.put('floodlight', 39, -7);
    g.step();
    if (fuelled) g.fill(gen);
    g.clock.jumpTo('night', 250);
    let breach = -1;
    g.sim.events.on('base/wallBroken', () => {
      if (breach < 0) breach = g.sim.tick;
    });
    const start = g.sim.tick;
    const zs = getZombies(g.sim, CONTENT);
    for (let i = 0; i < 10; i++) zs.brain.alert(zs.spawn('walker', 50 + (i % 2), -4 + i, 2));
    for (let t = 0; t < seconds(120) && breach < 0; t++) g.step();
    return (breach - start) * SIM_STEP;
  };

  it('with the lights on, the east wall holds clearly longer than in the dark', () => {
    const lit = night(true),
      dark = night(false);
    expect(dark).toBeGreaterThan(0);
    expect(lit, `lit ${lit.toFixed(1)} s, dark ${dark.toFixed(1)} s`).toBeGreaterThan(dark * 1.25);
  });
});

describe('saves (B23)', () => {
  it('fuel, battery charge and spent traps come back after a save and load', () => {
    const a = game();
    const gen = a.put('generator', 32, 2);
    const bat = a.put('battery-bank', 28, 2);
    a.put('solar-panel', 30, -2);
    const strip = a.put('spike-strip', 30, 12);
    a.step();
    a.fill(gen);
    a.step(seconds(20)); // the sun charges the battery
    const zs = getZombies(a.sim, CONTENT);
    const e = zs.spawn('walker', 30, 16, 1);
    a.step();
    const T = a.sim.c.Transform;
    T.x[e] = T.px[e] = 30;
    T.z[e] = T.pz[e] = 12;
    a.step(3);
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = game();
    loadParts(b.sim, data);
    expect(b.power.fuel(gen)).toBeCloseTo(a.power.fuel(gen), 5);
    expect(b.power.charge(bat)).toBeCloseTo(a.power.charge(bat), 0);
    expect(b.power.charge(bat)).toBeGreaterThan(0);
    expect(b.traps.uses(strip)).toBe(a.traps.uses(strip));
    expect(b.traps.uses(strip)).toBe(CONTENT.structures.get('spike-strip').trap!.uses - 1);
  });
});
