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

  it('the idle cap (10 fps behind a menu) draws one frame in six at 60 Hz and keeps the time', () => {
    const p = new FramePacer();
    let drawn = 0,
      simulated = 0;
    for (let i = 0; i < 120; i++) {
      const dt = p.frame(i * (1000 / 60), 1 / 60, true, 10);
      if (dt === null) continue;
      drawn++;
      simulated += dt;
    }
    expect(drawn).toBe(20);
    expect(simulated).toBeGreaterThan(1.8);
    // Leaving the menu: the next frame draws at once, with the time carried since the last one.
    const back = p.frame(120 * (1000 / 60), 1 / 60, false);
    expect(back).not.toBeNull();
    expect(simulated + (back ?? 0)).toBeCloseTo(121 / 60, 5);
  });
});
