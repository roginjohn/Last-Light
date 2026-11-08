import { describe, expect, it } from 'vitest';
import { FixedStepClock, SIM_STEP } from './fixedStep';
import { lerp } from './math';

/** Simulates a constant-velocity object driven by the clock and returns rendered positions per frame. */
function renderTrace(frameHz: number, seconds: number, velocity = 1): number[] {
  const clock = new FixedStepClock();
  let prev = 0;
  let cur = 0;
  const out: number[] = [];
  for (let f = 0; f < frameHz * seconds; f++) {
    const ticks = clock.advance(1 / frameHz);
    for (let t = 0; t < ticks; t++) {
      prev = cur;
      cur += velocity * SIM_STEP;
    }
    out.push(lerp(prev, cur, clock.alpha));
  }
  return out;
}

describe('FixedStepClock', () => {
  it('runs 20 ticks per simulated second', () => {
    const clock = new FixedStepClock();
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += clock.advance(1 / 60);
    expect(ticks).toBe(20);
  });

  it.each([30, 60, 144])('gives smooth, monotonic interpolation at %i Hz', (hz) => {
    const trace = renderTrace(hz, 3);
    // Before the first sim tick there is nothing to interpolate between (expected one-tick latency).
    const warmup = Math.ceil(hz * SIM_STEP) + 1;
    for (let i = warmup; i < trace.length; i++) {
      const step = (trace[i] ?? 0) - (trace[i - 1] ?? 0);
      expect(step).toBeGreaterThanOrEqual(-1e-9); // never moves backwards
      expect(Math.abs(step - 1 / hz)).toBeLessThan(1e-6); // moves exactly one frame's worth
    }
  });

  it('caps ticks after a long stall instead of spiralling (hidden tab)', () => {
    const clock = new FixedStepClock();
    expect(clock.advance(30)).toBe(5);
    expect(clock.alpha).toBe(0);
    expect(clock.advance(1 / 60)).toBe(0);
  });

  it('ignores negative frame time', () => {
    const clock = new FixedStepClock();
    expect(clock.advance(-1)).toBe(0);
    expect(clock.alpha).toBe(0);
  });
});
