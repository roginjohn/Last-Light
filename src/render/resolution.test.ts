import { describe, expect, it } from 'vitest';
import { ResolutionGovernor } from './resolution';

const run = (g: ResolutionGovernor, frameMs: number, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) g.update(frameMs, 1 / 60);
};

describe('dynamic resolution (M1)', () => {
  it('steps down under sustained load, never below the minimum', () => {
    const g = new ResolutionGovernor(16.7);
    run(g, 26, 2);
    expect(g.scale).toBeLessThan(1);
    run(g, 40, 20);
    expect(g.scale).toBe(0.6);
  });

  it('climbs back slowly when there is headroom, and ignores a single slow frame', () => {
    const g = new ResolutionGovernor(16.7);
    run(g, 30, 10);
    const low = g.scale;
    run(g, 8, 4);
    expect(g.scale).toBeGreaterThan(low);
    const fresh = new ResolutionGovernor(16.7);
    fresh.update(60, 1 / 60); // one hitch
    run(fresh, 10, 0.5);
    expect(fresh.scale).toBe(1);
  });
});
