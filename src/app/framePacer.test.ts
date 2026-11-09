import { describe, expect, it } from 'vitest';
import { FramePacer } from './framePacer';

describe('FramePacer (battery saver)', () => {
  it('at 60 Hz with the cap on it draws every other frame and loses no time', () => {
    const p = new FramePacer();
    let drawn = 0,
      simulated = 0;
    for (let i = 0; i < 120; i++) {
      const dt = p.frame(i * (1000 / 60), 1 / 60, true);
      if (dt === null) continue;
      drawn++;
      simulated += dt;
    }
    expect(drawn).toBe(60);
    expect(simulated).toBeCloseTo(119 / 60, 5); // everything but the last skipped frame's time
  });

  it('with the cap off every frame draws with its own time', () => {
    const p = new FramePacer();
    expect(p.frame(0, 0.016, false)).toBeCloseTo(0.016);
    expect(p.frame(16, 0.016, false)).toBeCloseTo(0.016);
  });
});
