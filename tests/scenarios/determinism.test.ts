import { query } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { registerSandbox } from '../../src/sim/sandbox';
import { Simulation } from '../../src/sim/simulation';

const SANDBOX = CONTENT.balance.sandbox;

/** Runs the sandbox for N ticks (with an optional scripted input burst) and returns all positions. */
function run(seed: number, ticks: number, withInput = false): number[] {
  const sim = new Simulation(seed);
  registerSandbox(sim, SANDBOX);
  for (let t = 0; t < ticks; t++) {
    if (withInput && t >= 100 && t < 140) sim.commands.push('sandbox/move', { x: 1, z: 0 });
    sim.step();
  }
  const { Transform } = sim.c;
  return Array.from(query(sim.world, [Transform])).flatMap((e: number) => [Transform.x[e]!, Transform.z[e]!, Transform.rot[e]!]);
}

describe('simulation determinism', () => {
  it('same seed + same commands → identical world after 600 ticks', () => {
    expect(run(42, 600, true)).toEqual(run(42, 600, true));
  });
  it('a different seed gives a different world', () => {
    expect(run(42, 600)).not.toEqual(run(43, 600));
  });
  it('player input moves the probe by speed × time', () => {
    const sim = new Simulation(1);
    const eid = registerSandbox(sim, SANDBOX);
    const { Transform } = sim.c;
    for (let t = 0; t < 20; t++) {
      sim.commands.push('sandbox/move', { x: 1, z: 0 });
      sim.step();
    }
    expect(Transform.x[eid]).toBeCloseTo(SANDBOX.controlSpeed, 3); // controlSpeed m/s for 1 s
    expect(Transform.px[eid]).toBeCloseTo(SANDBOX.controlSpeed * 0.95, 3); // previous tick kept for interpolation
  });
  it('two simulations never share component data', () => {
    const a = new Simulation(1),
      b = new Simulation(1);
    const ea = registerSandbox(a, SANDBOX),
      eb = registerSandbox(b, SANDBOX);
    for (let t = 0; t < 10; t++) {
      a.commands.push('sandbox/move', { x: 1, z: 0 });
      a.step();
      b.step();
    }
    expect(a.c.Transform.x[ea]).toBeCloseTo(SANDBOX.controlSpeed / 2, 3);
    expect(b.c.Transform.x[eb]).not.toBeCloseTo(SANDBOX.controlSpeed / 2, 1);
  });
  it('rejects duplicate system names', () => {
    const sim = new Simulation(1);
    sim.addSystem('a', () => {});
    expect(() => sim.addSystem('a', () => {})).toThrow(/twice/);
  });
});
