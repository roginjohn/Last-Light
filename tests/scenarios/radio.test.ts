import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getPerception } from '../../src/sim/ai/senses';
import { registerBase } from '../../src/sim/base';
import { registerNight } from '../../src/sim/director';
import { nightBudget } from '../../src/sim/director/plan';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRadio } from '../../src/sim/radio';
import { rollMorning, weatherOn } from '../../src/sim/radio/roll';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerSurvival } from '../../src/sim/survival';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const R = CONTENT.balance.radio;
const POINTS = CONTENT.bases.get('pinewood-home').spawnPoints.map((p) => p.id);
const seconds = (s: number) => Math.round(s / SIM_STEP);
const roll = (seed: number | string, day: number) => rollMorning(R, { seed, day, bigNight: nightBudget(CONTENT, day).big, points: POINTS });

/** Rook at home with the clock, base, director, inventory, survival, stealth and the radio. */
function game(seed: number | string = 7) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const night = registerNight(sim, CONTENT, 'first-night');
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  registerStealth(sim, CONTENT, p, inv);
  const survival = registerSurvival(sim, CONTENT, p, inv);
  const radio = registerRadio(sim, CONTENT, base, inv, p);
  const zombies = getZombies(sim, CONTENT);
  const ctx = { events: sim.events } as SimContext;
  const bench = () => base.edit.add(ctx, CONTENT.structures.get(R.bench), 30, 9, 0);
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const at = (x: number, z: number) => {
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const events: string[] = [];
  for (const k of ['radio/morning', 'radio/landed', 'radio/opened', 'radio/weather'] as const) sim.events.on(k, () => events.push(k));
  return { sim, p, clock, base, night, inv, survival, radio, zombies, bench, step, at, events, hold: (on: boolean) => (interact = on) };
}

/** The first day (from `from`) whose morning has a message of `kind`, for a seed. */
function dayWith(kind: 'drop' | 'horde', seed: number | string, from = 2): number {
  for (let d = from; d < 60; d++) if (roll(seed, d).some((e) => e.kind === kind)) return d;
  throw new Error(`no ${kind} in 60 days`);
}

describe('radio (B25): the morning messages', () => {
  it('are reproducible by seed: the same world and day always hear the same messages; other worlds hear others', () => {
    const a = Array.from({ length: 30 }, (_, i) => roll('pinewood', i + 1));
    const b = Array.from({ length: 30 }, (_, i) => roll('pinewood', i + 1));
    expect(b).toEqual(a);
    const c = Array.from({ length: 30 }, (_, i) => roll('elsewhere', i + 1));
    expect(c).not.toEqual(a);
    expect(Array.from({ length: 30 }, (_, i) => weatherOn(R, 'pinewood', i + 1).id)).toEqual(
      Array.from({ length: 30 }, (_, i) => weatherOn(R, 'pinewood', i + 1).id),
    );
  });

  it('each day offers 2–3: the weather report first, at most one of each kind, only what is open that day', () => {
    const kinds = new Set<string>();
    for (const seed of [1, 2, 3, 'pinewood', 'x']) {
      for (let day = 1; day <= 40; day++) {
        const m = roll(seed, day);
        expect(m.length, `seed ${seed} day ${day}`).toBeGreaterThanOrEqual(2);
        expect(m.length).toBeLessThanOrEqual(3);
        expect(m[0]!.kind).toBe('weather');
        expect(new Set(m.map((e) => e.kind)).size).toBe(m.length);
        for (const e of m) {
          kinds.add(e.id);
          if (e.kind === 'weather') continue;
          expect(R.table.find((t) => t.id === e.id)!.from).toBeLessThanOrEqual(day);
          if (e.kind === 'horde') expect(nightBudget(CONTENT, day).big).toBe(false); // a Big Night is announced anyway
          if (e.kind === 'drop' || e.kind === 'distress') expect(R.drop.sites.some((s) => s.id === e.site)).toBe(true);
          if (e.kind === 'drop') {
            expect(R.drop.sites.some((s) => s.id === e.site)).toBe(true);
            expect(e.hour).toBeGreaterThanOrEqual(R.drop.hours[0]);
            expect(e.hour).toBeLessThanOrEqual(R.drop.hours[1]);
          }
        }
      }
    }
    expect([...kinds].sort()).toEqual(['distress-call', 'drop-food', 'drop-rare', 'drop-tools', 'horde-warning', 'weather']); // every event comes up
  });

  it('needs a standing radio bench; one built later in the day hears that day’s messages', () => {
    const g = game();
    g.clock.jumpTo('day', 400, 3);
    g.step(2);
    expect(g.radio.events()).toHaveLength(0);
    expect(g.events).not.toContain('radio/morning');
    g.bench();
    g.step(2);
    expect(g.radio.events()).toEqual(roll(7, 3));
    expect(g.events).toContain('radio/morning');
  });

  it('a bench standing at dawn hears the next morning’s messages at 06:00', () => {
    const g = game();
    g.bench();
    g.clock.jumpTo('dawn', 1, 4);
    g.step(seconds(2));
    expect(g.clock.day()).toBe(5);
    expect(g.radio.events()).toEqual(roll(7, 5));
  });
});

describe('radio (B25): a supply drop', () => {
  it('lands at its hour, loud, with walkers drawn in; Rook holds interact to open it; emptied, it’s gone', () => {
    const day = dayWith('drop', 7);
    const g = game();
    g.bench();
    g.clock.jumpTo('day', CONTENT.balance.time.day - 10, day); // 06:17
    g.step(2);
    const d = g.radio.drop()!;
    expect(d.landed).toBe(false);
    // On to its hour.
    const hourLength = CONTENT.balance.time.day / 12;
    g.clock.jumpTo('day', CONTENT.balance.time.day - (d.hour - 6) * hourLength - 1, day);
    g.step(seconds(2));
    expect(g.radio.drop()!.landed).toBe(true);
    expect(g.events).toContain('radio/landed');
    // Rook walks over and opens it.
    g.at(d.x + 1, d.z);
    const count = () => g.inv.backpack.slots.reduce((n, s) => n + (s?.count ?? 0), 0);
    const had = count();
    g.hold(true);
    g.step(seconds(R.drop.hold + 0.5));
    g.hold(false);
    expect(g.events).toContain('radio/opened');
    expect(count()).toBeGreaterThan(had);
    // Everything that fit came out; the crate is gone once it's empty (or keeps what didn't fit).
    const left = g.radio.drop();
    if (left) expect(left.contents.length).toBeGreaterThan(0);
  });

  it('is gone the next morning if nobody came', () => {
    const day = dayWith('drop', 7);
    const g = game();
    g.bench();
    g.clock.jumpTo('day', 100, day);
    g.step(2);
    expect(g.radio.drop()).not.toBeNull();
    g.clock.jumpTo('dawn', 1, day);
    g.step(seconds(2));
    if (!roll(7, day + 1).some((e) => e.kind === 'drop')) expect(g.radio.drop()).toBeNull();
    else expect(g.radio.drop()!.landed).toBe(false); // tomorrow's, not yesterday's
  });
});

describe('radio (B25): a horde warning', () => {
  it('tonight is bigger and comes from the warned side; the dusk forecast is what comes', () => {
    const day = dayWith('horde', 7);
    const warned = roll(7, day).find((e) => e.kind === 'horde');
    if (warned?.kind !== 'horde') throw new Error('no warning');
    const plain = game();
    plain.clock.jumpTo('day', 5, day);
    plain.step(seconds(6)); // into dusk: the forecast
    const g = game();
    g.bench();
    g.clock.jumpTo('day', 5, day);
    g.step(seconds(6));
    const without = plain.night.plan()!,
      withIt = g.night.plan()!;
    expect(withIt.budget).toBeCloseTo(without.budget * R.horde.budget, 0);
    const walkersFrom = (p: typeof withIt) =>
      p.waves
        .flatMap((w) => w.spawns)
        .filter((s) => s.zombie === 'walker' && s.point === warned.point)
        .reduce((n, s) => n + s.count, 0);
    const walkers = (p: typeof withIt) =>
      p.waves
        .flatMap((w) => w.spawns)
        .filter((s) => s.zombie === 'walker')
        .reduce((n, s) => n + s.count, 0);
    expect(walkersFrom(withIt) / walkers(withIt)).toBeGreaterThan(0.5); // the bulk comes from the warned side
  });
});

describe('radio (B25): weather', () => {
  const dayOf = (id: string) => {
    for (let d = 2; d < 80; d++) if (weatherOn(R, 7, d).id === id) return d;
    throw new Error(`no ${id}`);
  };

  it('day 1 is clear; fog shortens zombies’ sight, with or without a radio', () => {
    expect(weatherOn(R, 7, 1).id).toBe('clear');
    const g = game();
    g.clock.jumpTo('day', 300, dayOf('fog'));
    g.step(2);
    expect(g.radio.weather().id).toBe('fog');
    const fog = R.weather.kinds.find((k) => k.id === 'fog')!;
    expect(getPerception(g.sim).visibility(40, 0)).toBeCloseTo(fog.sight, 5);
    g.clock.jumpTo('day', 300, dayOf('clear'));
    g.step(2);
    expect(getPerception(g.sim).visibility(40, 0)).toBeCloseTo(1, 5);
  });

  it('heat makes water drain faster', () => {
    const drained = (day: number) => {
      const g = game();
      g.clock.jumpTo('day', 400, day);
      g.step(2);
      const before = g.survival.need('water');
      g.step(seconds(30));
      return before - g.survival.need('water');
    };
    const heat = R.weather.kinds.find((k) => k.id === 'heat')!;
    expect(drained(dayOf('heat')) / drained(dayOf('clear'))).toBeCloseTo(heat.water, 1);
  });
});

describe('radio (B25): saves', () => {
  it('comes back after a save and load: the messages, the crate and what is left in it, the weather', () => {
    const day = dayWith('drop', 7);
    const a = game();
    a.bench();
    const d0 = roll(7, day).find((e) => e.kind === 'drop');
    if (d0?.kind !== 'drop') throw new Error('no drop');
    const hourLength = CONTENT.balance.time.day / 12;
    a.clock.jumpTo('day', CONTENT.balance.time.day - (d0.hour - 6) * hourLength - 1, day);
    a.step(seconds(2));
    a.at(a.radio.drop()!.x + 1, a.radio.drop()!.z);
    a.inv.backpack.slots.forEach((_, i) => a.inv.backpack.slots[i] === null && a.inv.backpack.add('stone', 1, a.inv.rules)); // nearly full
    a.hold(true);
    a.step(seconds(R.drop.hold + 0.5));
    a.hold(false);
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = game();
    b.bench();
    loadParts(b.sim, data);
    b.step();
    expect(b.radio.events()).toEqual(a.radio.events());
    expect(b.radio.drop()).toEqual(a.radio.drop());
    expect(b.radio.weather().id).toBe(a.radio.weather().id);
  });
});
