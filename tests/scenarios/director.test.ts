import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerNight } from '../../src/sim/director';
import { nightBudget, planNight, type NightPlan, type PlanInputs } from '../../src/sim/director/plan';
import { registerPlayer } from '../../src/sim/player';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const D = CONTENT.balance.director;
const NIGHT = 'first-night';
const quiet = (night: number): PlanInputs => ({ night, rating: 0, loudSeconds: 0, weakest: null, gate: null });
const count = (p: NightPlan, zombie?: string) =>
  p.waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + (zombie && s.zombie !== zombie ? 0 : s.count), 0), 0);
/** Threat points spent: armored walkers (B45) are walkers in scrap armor, bought at a walker's cost. */
const costOf = (zombie: string) =>
  D.roster.find((r) => r.zombie === (zombie === D.armor?.zombie ? D.roster[0]!.zombie : zombie))?.cost ?? 0;
const cost = (p: NightPlan) => p.waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + s.count * costOf(s.zombie), 0), 0);
/** Rounding Screamers up to whole packs (B45) can spend up to a pack less one over the budget. */
const packSlack = (night: number) =>
  D.packs && night >= D.packs.from ? (D.packs.size - 1) * (D.roster.find((r) => r.zombie === D.packs!.zombie)?.cost ?? 0) : 0;

describe('night director (B19): nights 1–30 stay within bands', () => {
  const plans = Array.from({ length: 30 }, (_, i) => planNight(CONTENT, NIGHT, quiet(i + 1)));

  it('2–3 waves that fit inside the night; never more than maxPerWave in a wave', () => {
    for (const p of plans) {
      expect(p.waves.length).toBeGreaterThanOrEqual(2);
      expect(p.waves.length).toBeLessThanOrEqual(3);
      const used = p.waves.reduce((t, w) => t + w.timeout, 0) + D.gap * (p.waves.length - 1);
      expect(used, `night ${p.night}`).toBeLessThan(CONTENT.balance.time.night);
      for (const w of p.waves) expect(w.spawns.reduce((n, s) => n + s.count, 0)).toBeLessThanOrEqual(D.maxPerWave);
    }
  });

  it('Big Nights every 7th night, each led by exactly one boss in its last wave', () => {
    for (const p of plans) {
      expect(p.big).toBe(p.night % D.period === 0);
      expect(count(p, D.boss)).toBe(p.big ? 1 : 0);
      if (p.big) expect(p.waves.at(-1)?.spawns.some((s) => s.zombie === D.boss)).toBe(true);
    }
  });

  it('a sawtooth: each week climbs to its Big Night, then drops; the trend grows', () => {
    const b = (n: number) => nightBudget(CONTENT, n).budget;
    for (const week of [0, 1, 2, 3]) {
      const first = week * 7 + 1;
      for (let n = Math.max(2, first); n < first + 6; n++) expect(b(n + 1), `night ${n + 1}`).toBeGreaterThanOrEqual(b(n));
      if (week < 3) expect(b(first + 7), `after night ${first + 6}`).toBeLessThan(b(first + 6));
    }
    expect(b(14)).toBeGreaterThan(b(7));
    expect(b(9)).toBeGreaterThan(b(2));
  });

  it('the horde, its cost and its health stay in bands', () => {
    for (const p of plans) {
      const zombies = count(p);
      if (p.night === 1) {
        expect(zombies).toBe(22); // the hand-made first night: gentle, no Brute
        continue;
      }
      expect(zombies, `night ${p.night}`).toBeGreaterThanOrEqual(10);
      expect(zombies, `night ${p.night}`).toBeLessThanOrEqual(D.maxPerWave * p.waves.length);
      // Spent within one roster cost of the budget (walkers fill up), unless a wave was trimmed to fit.
      if (zombies < D.maxPerWave)
        expect(Math.abs(cost(p) - p.budget), `night ${p.night}`).toBeLessThanOrEqual(D.roster[0]!.cost + packSlack(p.night) + 0.01);
      expect(p.health).toBeGreaterThanOrEqual(1);
      expect(p.health).toBeLessThanOrEqual(D.health.cap);
    }
    expect(plans[29]!.health).toBeGreaterThan(plans[1]!.health);
  });

  it('specials come in on their nights: runners from night 2, Brutes later; specials are in the plan (telegraphed)', () => {
    for (const p of plans.slice(1)) {
      for (const r of D.roster) if (p.night < r.from) expect(count(p, r.zombie), `${r.zombie} on night ${p.night}`).toBe(0);
    }
    expect(count(plans[1]!, 'runner')).toBeGreaterThan(0);
    expect(plans.slice(2, 10).some((p) => count(p, 'brute') > 0)).toBe(true);
  });

  it('a strong base and a loud day draw a bigger horde, up to their caps', () => {
    const base = planNight(CONTENT, NIGHT, quiet(10)).budget;
    const strong = planNight(CONTENT, NIGHT, { ...quiet(10), rating: 300 }).budget;
    const loud = planNight(CONTENT, NIGHT, { ...quiet(10), loudSeconds: 1e6 }).budget;
    expect(strong / base).toBeCloseTo(1 + Math.min(D.rating.max, 3 * D.rating.per100), 1);
    expect(loud / base).toBeCloseTo(1 + D.noise.max, 1);
  });

  it('they mass at the weakest wall and Brutes come at the gate, by direction from home', () => {
    const p = planNight(CONTENT, NIGHT, { ...quiet(13), weakest: { x: 37, z: 1 }, gate: { x: 25, z: -1 } });
    const walkers = (point: string) =>
      p.waves.reduce((n, w) => n + w.spawns.filter((s) => s.zombie === 'walker' && s.point === point).reduce((m, s) => m + s.count, 0), 0);
    expect(walkers('east-road')).toBeGreaterThan(walkers('west-road'));
    const brutes = p.waves.flatMap((w) => w.spawns.filter((s) => s.zombie === 'brute'));
    expect(brutes.length).toBeGreaterThan(0);
    for (const s of brutes) expect(s.point).toBe('west-road');
  });

  it('is deterministic: the same inputs plan the same night', () => {
    expect(planNight(CONTENT, NIGHT, quiet(17))).toEqual(planNight(CONTENT, NIGHT, quiet(17)));
  });
});

/** The real street and base with the clock and the director. */
function scene() {
  const sim = new Simulation(11);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const night = registerNight(sim, CONTENT, NIGHT);
  const zombies = getZombies(sim, CONTENT);
  const combat = getCombat(sim, CONTENT);
  // Count what actually spawns (the director spawns through this handle).
  const spawned: { zombie: string }[] = [];
  const spawn = zombies.spawn.bind(zombies);
  zombies.spawn = (id, x, z, leash) => {
    spawned.push({ zombie: id });
    return spawn(id, x, z, leash);
  };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  /** Kills everything alive but Rook (the waves end early), through the damage pipeline. */
  const killAll = () => {
    const ctx = { world: sim.world, events: sim.events, dt: 0.05, tick: sim.tick } as unknown as SimContext;
    for (let e = 0; e < combat.Health.max.length; e++)
      if (e !== p.eid && combat.Health.max[e]! > 0 && !combat.isDead(e)) combat.hurt(ctx, e, 1e6);
  };
  return { sim, p, clock, base, night, zombies, combat, spawned, step, killAll };
}

const tally = (list: { zombie: string }[]) =>
  list.reduce<Record<string, number>>((t, s) => ({ ...t, [s.zombie]: (t[s.zombie] ?? 0) + 1 }), {});

describe('night director (B19): the forecast is what spawns', () => {
  it('night 7: the dusk forecast is a Big Night, and every wave spawns exactly what it said, tougher than night 1', () => {
    const { clock, night, spawned, step, combat, zombies } = scene();
    clock.jumpTo('dusk', 2, 7);
    const plan = night.plan();
    expect(plan?.night).toBe(7);
    expect(plan?.big).toBe(true);
    const forecast = plan!.waves.map((w) =>
      w.spawns.reduce<Record<string, number>>((t, s) => ({ ...t, [s.zombie]: (t[s.zombie] ?? 0) + s.count }), {}),
    );
    step(3 * 20); // nightfall: wave 1
    expect(night.phase()).toBe('wave');
    expect(tally(spawned)).toEqual(forecast[0]);
    // Health is scaled for the night.
    const walker = [...Array(combat.Health.max.length).keys()].find(
      (e) => zombies.Zombie.type[e] === CONTENT.zombies.all.findIndex((z) => z.id === 'walker') && combat.Health.max[e]! > 0,
    );
    if (walker !== undefined) expect(combat.Health.max[walker]).toBeCloseTo(CONTENT.zombies.get('walker').health * plan!.health, 3);
    for (let w = 1; w < plan!.waves.length; w++) {
      const before = spawned.length;
      expect(night.phase() === 'wave' || night.phase() === 'gap').toBe(true);
      // Wait out the wave's timeout and the gap.
      for (let t = 0; t < 400 * 20 && night.wave() < w; t++) step();
      expect(tally(spawned.slice(before))).toEqual(forecast[w]);
    }
    expect(night.spawned()).toBe(spawned.length);
  }, 60_000);

  it('the bell brings the next wave during a gap and counts toward XP; the next-wave card shows it', () => {
    const { sim, clock, night, step, killAll } = scene();
    clock.jumpTo('dusk', 1, 3);
    step(2 * 20);
    expect(night.phase()).toBe('wave');
    killAll();
    for (let i = 0; i < 40 && night.phase() !== 'gap'; i++) step();
    expect(night.phase()).toBe('gap');
    expect(night.next()).toEqual(night.plan()!.waves[1]);
    const rung: number[] = [];
    sim.events.on('night/bell', (e) => rung.push(e.wave));
    sim.commands.push('night/bell', {});
    step();
    expect(rung).toEqual([1]);
    expect(night.phase()).toBe('wave');
    expect(night.wave()).toBe(1);
    expect(night.bells()).toBe(1);
    sim.commands.push('night/bell', {}); // not in a gap: nothing
    step();
    expect(night.bells()).toBe(1);
  }, 30_000);

  it('a breach costs twice: stations near it lose HP, and the dawn bonus drops; dawn reports the night', () => {
    const { sim, clock, night, base, step } = scene();
    // A sawhorse inside the walls (the building rules are B17's business: place it directly).
    const ctx = { events: sim.events } as unknown as SimContext;
    const sawhorse = base.edit.add(ctx, CONTENT.structures.get('sawhorse'), 30, 3, 0);
    clock.jumpTo('dusk', 1, 2);
    step(2 * 20);
    const hp = base.walls.hp[sawhorse]!;
    const wall = base.walls.station.findIndex((s, i) => !s && base.walls.gate[i] === 0);
    // Break a wall the way zombies do.
    sim.events.emit('ai/wallHit', { wall, damage: 9999, eid: 0 } as never);
    expect(night.breaches()).toBe(1);
    expect(base.walls.hp[sawhorse]).toBeCloseTo(hp * (1 - D.breach.stationDamage), 3);
    expect(night.bonus()).toBeCloseTo(1 - D.breach.dawnPenalty, 5);
    const dawn: unknown[] = [];
    sim.events.on('night/dawn', (e) => dawn.push(e));
    clock.jumpTo('dawn');
    expect(dawn).toEqual([expect.objectContaining({ night: 2, breaches: 1, bonus: 1 - D.breach.dawnPenalty })]);
  }, 30_000);
});
