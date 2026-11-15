import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from './resolution';

/**
 * A display and a GPU: a frame costs `cost` ms at full size and scales with the pixels drawn; it is
 * shown at the next refresh after it's done (vsync), never faster than the display's own pace.
 */
function device(g: ResolutionGovernor, refreshMs: number) {
  let changes = 0;
  return {
    get changes() {
      return changes;
    },
    run(cost: number, seconds: number) {
      let interval = refreshMs;
      for (let t = 0; t < seconds; t += interval / 1000) {
        interval = Math.max(1, Math.ceil((cost * g.scale * g.scale) / refreshMs - 1e-9)) * refreshMs;
        if (g.update(interval, interval / 1000)) changes++;
      }
      return interval;
    },
  };
}

describe('dynamic resolution (M1; watches the time between frames)', () => {
  it('a fast phone stays at full size', () => {
    const g = new ResolutionGovernor(16.7);
    const d = device(g, 16.7);
    expect(d.run(9, 60)).toBeCloseTo(16.7);
    expect(g.scale).toBe(1);
    expect(d.changes).toBe(0);
  });

  it('a phone whose GPU is too slow at full size settles on a smaller size at 60 fps, without pumping', () => {
    const g = new ResolutionGovernor(16.7);
    const d = device(g, 16.7);
    d.run(24, 30); // 24 ms a frame at full size: every other refresh missed
    expect(g.scale).toBeLessThan(1);
    expect(g.scale).toBeGreaterThanOrEqual(0.6);
    const settled = d.changes;
    const pace = d.run(24, 300);
    expect(pace).toBeCloseTo(16.7); // on time
    expect(g.scale).toBeGreaterThanOrEqual(0.7); // and no smaller than it has to be (24 × 0.8² = 15.4 ms)
    expect(d.changes - settled).toBeLessThanOrEqual(20); // probes get rarer (3 s, 6 s … a minute apart), each one step up and back
  });

  it('too heavy for 60 fps at any size: holds 30 at the biggest size that keeps it, and recovers when the load goes', () => {
    const g = new ResolutionGovernor(16.7);
    const d = device(g, 16.7);
    d.run(60, 6);
    expect(g.scale).toBe(0.6); // down to the minimum first, never below
    const pace = d.run(60, 120);
    expect(pace).toBeCloseTo(33.4, 0); // 60 × 0.7² = 29 ms: every other refresh
    expect(g.scale).toBeGreaterThanOrEqual(0.65);
    expect(g.scale).toBeLessThanOrEqual(0.75);
    d.run(9, 90); // the horde is gone, the phone cooled
    expect(g.cap).toBe(0);
    expect(g.scale).toBe(1);
  });

  it('a display capped at 30 fps (iOS Low Power Mode) is not a reason to stay blurry', () => {
    const g = new ResolutionGovernor(16.7);
    const d = device(g, 33.3); // frames come every 33 ms however little is drawn
    d.run(5, 60);
    expect(g.cap).toBeGreaterThan(30);
    expect(g.scale).toBe(1);
    const fast = device(g, 16.7); // Low Power Mode off again
    fast.run(5, 5);
    expect(g.cap).toBe(0);
    fast.run(30, 20); // and now a real overload is acted on against 60 fps again
    expect(g.scale).toBeLessThan(1);
  });

  it('holds 30 fps with the battery saver (a 33 ms target)', () => {
    const g = new ResolutionGovernor(33.3);
    const d = device(g, 33.3);
    d.run(20, 30);
    expect(g.scale).toBe(1);
    expect(g.cap).toBe(0);
  });

  it('ignores a single slow frame and long stalls', () => {
    const g = new ResolutionGovernor(16.7);
    g.update(120, 0.12); // one hitch
    for (let i = 0; i < 30; i++) g.update(16.7, 1 / 60);
    for (let i = 0; i < 10; i++) g.update(900, 0.9); // the tab was away, a tile loaded
    expect(g.scale).toBe(1);
  });
});
