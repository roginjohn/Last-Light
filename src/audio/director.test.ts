import { describe, expect, it } from 'vitest';
import { calm, layersFor, stepThreat, threatOf, type Threat } from './director';

const run = (t: Threat, target: number, seconds: number, dt = 0.05) => {
  for (let s = 0; s < seconds; s += dt) t = stepThreat(t, target, dt);
  return t;
};

describe('music director (B29)', () => {
  it('threat rises fast and falls slowly', () => {
    const up = run(calm(), 1, 1.5);
    expect(up.value).toBeGreaterThan(0.6);
    const down = run({ ...up, value: 1 }, 0, 1.5);
    expect(down.value).toBeGreaterThan(0.8);
    expect(run({ ...up, value: 1 }, 0, 30).value).toBeLessThan(0.05);
  });

  it('layers switch with hysteresis: no flicker around a threshold', () => {
    let t: Threat = { value: 0.31, drums: false, tension: false };
    t = stepThreat(t, 0.31, 0.05);
    expect(t.drums).toBe(true);
    let flips = 0;
    for (let i = 0; i < 400; i++) {
      const was = t.drums;
      t = stepThreat(t, 0.25 + 0.06 * Math.sin(i / 3), 0.05); // wobbling between 0.19 and 0.31
      if (t.drums !== was) flips++;
    }
    expect(flips).toBeLessThanOrEqual(1);
    expect(run(calm(), 1, 5).tension).toBe(true);
  });

  it('threat comes from the night, chasers, low health and alarms; a calm day is calm', () => {
    const base = { phase: 'day' as const, chasers: 0, health: 1, alarm: false, big: false };
    expect(threatOf(base)).toBe(0);
    expect(threatOf({ ...base, phase: 'night' })).toBeGreaterThan(0);
    expect(threatOf({ ...base, phase: 'night', big: true })).toBeGreaterThan(threatOf({ ...base, phase: 'night' }));
    expect(threatOf({ ...base, chasers: 3 })).toBeGreaterThan(0.3); // a chase by day brings the drums
    expect(threatOf({ ...base, health: 0.2 })).toBeGreaterThan(threatOf({ ...base, health: 0.9 }));
    expect(threatOf({ ...base, phase: 'night', chasers: 20, health: 0, alarm: true, big: true })).toBe(1);
  });

  it('day: the guitar now and then; night: the bed always, drums and tension with the threat', () => {
    const quiet = calm(),
      chase: Threat = { value: 0.7, drums: true, tension: true };
    expect(layersFor('day', quiet, true)).toEqual({ day: 0.8, night: 0, drums: 0, tension: 0 });
    expect(layersFor('day', quiet, false).day).toBe(0);
    expect(layersFor('day', chase, true)).toMatchObject({ day: 0, drums: 1, tension: 0 }); // a chase by day: drums only
    expect(layersFor('night', quiet, true)).toEqual({ day: 0, night: 1, drums: 0, tension: 0 });
    expect(layersFor('night', chase, true)).toEqual({ day: 0, night: 1, drums: 1, tension: 1 });
    expect(layersFor('dusk', quiet, true).night).toBe(0.5);
  });
});
