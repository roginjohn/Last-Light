import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerNight } from '../../src/sim/director';
import { registerPlayer } from '../../src/sim/player';
import { enableSiege, homeWalls } from '../../src/sim/siege';
import { simulateWave, swing, type SiegeGroup, type SiegeWall } from '../../src/sim/siege/simulate';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

const STREET = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));
const BASE = CONTENT.bases.get('pinewood-home');
const RULES = CONTENT.balance.director.siege;
const zombie = (id: string) => {
  const z = CONTENT.zombies.get(id);
  return { ...z, brute: z.behavior === 'brute' };
};
const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };

describe('the siege model (B38)', () => {
  const wall = (x: number, z: number, hp = 120, gate = false): SiegeWall => ({ x, z, hp, gate });
  const walkers = (count: number, x = 0, z = -20): SiegeGroup => ({ zombie: zombie('walker'), count, from: { x, z } });
  const home = { x: 0, z: 0 };

  it('the wall in the way takes blows at the zombies’ rate, at most a crowd of them at once, once they get there', () => {
    const z = zombie('walker');
    const rate = z.structureDamage / swing(z);
    const one = simulateWave([wall(0, -10, 1e6)], [walkers(1)], home, 60, RULES);
    const arrive = (10 * RULES.detour) / z.speed;
    expect(one.damage[0]).toBeCloseTo(rate * (60 - arrive), -1);
    const many = simulateWave([wall(0, -10, 1e6)], [walkers(20)], home, 60, RULES);
    expect(many.damage[0]! / one.damage[0]!).toBeCloseTo(RULES.crowd, 0); // the crowd cap
    expect(simulateWave([wall(0, -10, 1e6)], [walkers(1)], home, arrive - 1, RULES).damage[0]).toBe(0); // not there yet
  });

  it('light slows their blows; a wall far off the line is left alone; a Brute goes for the gate', () => {
    const lit = simulateWave([wall(0, -10, 1e6)], [walkers(3)], home, 60, RULES, () => 0.5);
    const dark = simulateWave([wall(0, -10, 1e6)], [walkers(3)], home, 60, RULES);
    expect(lit.damage[0]!).toBeLessThan(dark.damage[0]!);
    const two = simulateWave([wall(0, -10), wall(15, 0)], [walkers(3)], home, 60, RULES);
    expect(two.damage[1]).toBe(0);
    const brute: SiegeGroup = { zombie: zombie('brute'), count: 1, from: { x: 0, z: -20 } };
    const g = simulateWave([wall(0, -10, 1e6), wall(8, 0, 1e6, true)], [brute], home, 60, RULES);
    expect(g.damage[0]).toBe(0);
    expect(g.damage[1]!).toBeGreaterThan(0);
  });

  it('a wall breaks at 0 HP; a group whose way in is already open goes through', () => {
    const r = simulateWave([wall(0, -10, 30)], [walkers(4)], home, 60, RULES);
    expect(r.broken).toEqual([0]);
    expect(r.damage[0]).toBe(30);
    const open = simulateWave([wall(0, -10, 0), wall(3, -10, 120)], [walkers(4)], home, 60, RULES);
    expect(open.damage[1]).toBeLessThan(120); // only a spill, if anything
  });

  it('the same wave gives the same result (deterministic)', () => {
    const walls = [wall(0, -10), wall(2, -10), wall(-2, -10, 140, true)];
    const g = [walkers(6), { zombie: zombie('brute'), count: 1, from: { x: 5, z: -25 } }];
    expect(simulateWave(walls, g, home, 90, RULES)).toEqual(simulateWave(walls, g, home, 90, RULES));
  });
});

/** A real night at home with Rook inside, standing still and unhurt: how the walls fare. And the model's guess. */
function compare(night: number, seed: number): { real: number; model: number; realBroken: number; modelBroken: number } {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(STREET);
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const combat = getCombat(sim, CONTENT);
  const clock = registerClock(sim, CONTENT);
  const director = registerNight(sim, CONTENT, 'first-night');
  clock.jumpTo('dusk', 1, night);
  sim.step();
  const { walls } = homeWalls(base);
  const start = walls.map((w) => w.hp);
  let modelBroken = 0;
  for (const w of director.plan()!.waves) {
    const groups = w.spawns.map((s) => {
      const pt = BASE.spawnPoints.find((x) => x.id === s.point)!;
      return { zombie: zombie(s.zombie), count: s.count, from: { x: pt.x, z: pt.z } };
    });
    const r = simulateWave(walls, groups, BASE.home, w.timeout, RULES);
    r.damage.forEach((d, i) => (walls[i]!.hp -= d));
    modelBroken += r.broken.length;
  }
  const model = start.reduce((s, h, i) => s + h - walls[i]!.hp, 0);
  const hp0 = base.walls.hp.slice();
  let realBroken = 0;
  sim.events.on('base/wallBroken', () => realBroken++);
  for (let i = 0; i < (CONTENT.balance.time.night + 3) / SIM_STEP; i++) {
    combat.Health.hp[p.eid] = 1e6; // he hides inside, untouched
    sim.commands.push('player/input', idle);
    sim.step();
  }
  const real = base.walls.hp.reduce((s, h, i) => s + (base.walls.station[i] ? 0 : hp0[i]! - h), 0);
  return { real, model, realBroken, modelBroken };
}

describe('the siege model against real nights (B38): outcomes within bands', () => {
  it('across early, middle and Big nights, the simulated damage is within bands of a real night’s', () => {
    const runs = (
      [
        [2, 13],
        [4, 15],
        [7, 18],
        [12, 1],
        [20, 1],
      ] as const
    ).map(([n, s]) => ({ n, ...compare(n, s) }));
    for (const r of runs) {
      expect(r.real, `night ${r.n} real`).toBeGreaterThan(0);
      const ratio = r.model / r.real;
      expect(ratio, `night ${r.n}: model ${r.model.toFixed(0)} vs real ${r.real.toFixed(0)}`).toBeGreaterThan(0.35);
      expect(ratio, `night ${r.n}: model ${r.model.toFixed(0)} vs real ${r.real.toFixed(0)}`).toBeLessThan(1.75);
      expect(r.modelBroken, `night ${r.n} walls broken`).toBeGreaterThan(0);
      expect(Math.abs(r.modelBroken - r.realBroken), `night ${r.n} walls broken`).toBeLessThanOrEqual(7);
    }
    const mean = runs.reduce((s, r) => s + r.model / r.real, 0) / runs.length;
    expect(mean).toBeGreaterThan(0.7);
    expect(mean).toBeLessThan(1.3);
  }, 60_000);
});

/** Home with its walls and the clock; Rook somewhere. */
function night(rookAt: { x: number; z: number }, seed = 4) {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(STREET);
  const p = registerPlayer(sim, CONTENT, rookAt);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const combat = getCombat(sim, CONTENT);
  const clock = registerClock(sim, CONTENT);
  const director = registerNight(sim, CONTENT, 'first-night');
  enableSiege(sim);
  const T = sim.c.Transform;
  T.x[p.eid] = T.px[p.eid] = rookAt.x; // the base puts him home when it registers
  T.z[p.eid] = T.pz[p.eid] = rookAt.z;
  const run = (seconds: number, until?: () => boolean) => {
    for (let t = 0; t < seconds / SIM_STEP; t++) {
      combat.Health.hp[p.eid] = 1e6;
      sim.commands.push('player/input', idle);
      sim.step();
      if (until?.()) return true;
    }
    return false;
  };
  const hp = () => base.walls.hp.reduce((s, h, i) => s + (base.walls.station[i] ? 0 : h), 0);
  return { sim, p, base, clock, director, run, hp };
}

describe('the siege in the night (B38): Rook away', () => {
  const far = { x: BASE.home.x + 120, z: BASE.home.z };

  it('away at nightfall: the wave is simulated, lands when its time is up, and some of it hunts Rook where he is', () => {
    const s = night(far);
    const reports: unknown[] = [];
    s.sim.events.on('siege/report', (e) => reports.push(e));
    s.clock.jumpTo('dusk', 1, 5);
    expect(s.run(3, () => s.director.phase() === 'wave')).toBe(true);
    expect(s.director.siege()).toBe(true);
    const hunters = s.director.spawned();
    expect(hunters).toBeGreaterThan(0);
    // Nothing spawned at home: every zombie came up around Rook.
    const start = s.hp();
    s.run(1);
    expect(s.hp()).toBe(start); // nothing lands until the wave's time is up
    const planned = s.director.plan()!.waves[0]!.timeout;
    s.run(planned + 1);
    expect(s.hp()).toBeLessThan(start);
    expect(s.run(CONTENT.balance.time.night + 5, () => s.clock.phase() === 'dawn')).toBe(true);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ waves: s.director.plan()?.waves.length ?? 0 });
  }, 30_000);

  it('at home, the waves are real (nothing simulated)', () => {
    const s = night(BASE.home);
    s.clock.jumpTo('dusk', 1, 5);
    expect(s.run(3, () => s.director.phase() === 'wave')).toBe(true);
    expect(s.director.siege()).toBe(false);
  });

  it('asleep away (an outpost’s bed): the whole night is simulated at once and it’s dawn; never at home', () => {
    const home = night(BASE.home);
    home.clock.jumpTo('dusk', 30, 5);
    home.sim.commands.push('night/sleep', {});
    home.run(0.1);
    expect(home.clock.phase()).toBe('dusk');

    const s = night(far);
    let report: { waves: number; damage: number } | null = null;
    s.sim.events.on('siege/report', (e) => (report = e));
    s.clock.jumpTo('dusk', 30, 5);
    const start = s.hp();
    s.sim.commands.push('night/sleep', {});
    s.run(0.2);
    expect(s.clock.phase()).toBe('dawn');
    expect(report).not.toBeNull();
    expect(report!.waves).toBe(s.director.plan()?.waves.length ?? 3);
    expect(report!.damage).toBeCloseTo(start - s.hp(), 3);
    expect(s.director.spawned()).toBe(0); // asleep: nobody came for Rook
  });
});
