import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { Simulation } from '../../src/sim/simulation';
import { registerZombies } from '../../src/sim/zombies';

describe('300-zombie crowd (B05)', () => {
  it('spawns from scatter data inside its rectangle', () => {
    const sim = new Simulation(11);
    const { spawned } = registerZombies(sim, CONTENT, ['crowd-300']);
    expect(spawned).toHaveLength(300);
    const T = sim.c.Transform;
    for (const e of spawned) {
      expect(Math.abs(T.x[e]!)).toBeLessThanOrEqual(35);
      expect(Math.abs(T.z[e]!)).toBeLessThanOrEqual(3);
    }
  });

  it('simulates well inside the 4 ms per tick budget', () => {
    const sim = new Simulation(11);
    registerZombies(sim, CONTENT, ['crowd-300']);
    for (let t = 0; t < 20; t++) sim.step(); // warm-up
    const t0 = performance.now();
    for (let t = 0; t < 200; t++) sim.step();
    expect((performance.now() - t0) / 200).toBeLessThan(4);
  });
});
