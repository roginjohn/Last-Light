import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content';
import { SIM_STEP } from '../../core/fixedStep';
import { Simulation } from '../simulation';
import { getClock, registerClock, type DayPhase } from '.';

const T = CONTENT.balance.time;
const ticks = (s: number) => Math.round(s / SIM_STEP);

function setup() {
  const sim = new Simulation(1);
  const clock = registerClock(sim, CONTENT);
  const events: { phase: DayPhase; day: number; tick: number }[] = [];
  sim.events.on('time/phase', (e) => events.push({ ...e, tick: sim.tick }));
  const run = (s: number) => {
    for (let i = 0; i < ticks(s); i++) sim.step();
  };
  return { sim, clock, events, run };
}

describe('day/night clock (B12)', () => {
  it('runs day → dusk → night → dawn → the next day, on time, with the default lengths (~13.5 min)', () => {
    const { clock, events, run } = setup();
    expect(clock.phase()).toBe('day');
    expect(clock.hour()).toBe(6);
    expect(T.day + T.dusk + T.night + T.dawn).toBeGreaterThanOrEqual(13 * 60);
    expect(T.day + T.dusk + T.night + T.dawn).toBeLessThanOrEqual(15 * 60);
    run(T.day + T.dusk + T.night + T.dawn + 1);
    expect(events.map((e) => `${e.phase}${e.day}`)).toEqual(['dusk1', 'night1', 'dawn1', 'day2']);
    // Each change lands on the tick its phase length says (to within one tick).
    let at = 0;
    for (const [i, len] of [T.day, T.dusk, T.night, T.dawn].entries()) {
      at += len;
      expect(Math.abs(events[i]!.tick - ticks(at))).toBeLessThanOrEqual(1);
    }
    expect(clock.day()).toBe(2);
  });

  it('maps phases onto clock hours: noon mid-day, 19:00 mid-dusk, half past midnight mid-night', () => {
    const { clock, run } = setup();
    run(T.day / 2);
    expect(clock.hour()).toBeCloseTo(12, 1);
    clock.jumpTo('dusk', T.dusk / 2);
    expect(clock.hour()).toBeCloseTo(19, 1);
    clock.jumpTo('night', T.night / 2);
    expect(clock.hour()).toBeCloseTo(0.5, 1);
    expect(clock.cycle()).toBeCloseTo((T.day + T.dusk + T.night / 2) / (T.day + T.dusk + T.night + T.dawn), 3);
  });

  it('dusk build slow-down: only at dusk, only while something asks for it', () => {
    const { clock, run } = setup();
    clock.slowdown('build', true);
    expect(clock.speed()).toBe(1); // daytime: no effect
    clock.jumpTo('dusk');
    expect(clock.speed()).toBe(T.buildSlowdown);
    run(10);
    expect(clock.phaseLeft()).toBeCloseTo(T.dusk - 10 * T.buildSlowdown, 1);
    clock.slowdown('build', false);
    run(10);
    expect(clock.phaseLeft()).toBeCloseTo(T.dusk - 10 * T.buildSlowdown - 10, 1);
  });

  it('dawn triggers once per night, and jumpTo announces the phase', () => {
    const { clock, events, run } = setup();
    clock.jumpTo('night', 1);
    run(2);
    expect(events.filter((e) => e.phase === 'dawn')).toHaveLength(1);
    expect(events.map((e) => e.phase)).toEqual(['night', 'dawn']);
  });

  it('is one per simulation', () => {
    const sim = new Simulation(2);
    expect(getClock(sim)).toBeUndefined();
    expect(registerClock(sim, CONTENT)).toBe(registerClock(sim, CONTENT));
    expect(getClock(sim)).toBeDefined();
  });
});
