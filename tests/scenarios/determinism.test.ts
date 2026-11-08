import { query } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerZombies } from '../../src/sim/zombies';

const PLAYER = CONTENT.balance.player;
const input = (x: number, z: number, extra: Partial<{ sprint: boolean; crouch: boolean; dodge: boolean }> = {}) => ({
  move: { x, z },
  sprint: false,
  crouch: false,
  dodge: false,
  ...extra,
});

/** Runs the player and the street zombies for N ticks with a scripted input burst; returns every position. */
function run(seed: number, ticks: number): number[] {
  const sim = new Simulation(seed);
  registerPlayer(sim, PLAYER);
  registerZombies(sim, CONTENT, ['street-demo']);
  for (let t = 0; t < ticks; t++) {
    if (t >= 100 && t < 140) sim.commands.push('player/input', input(1, 0, { sprint: t > 120, dodge: t === 130 }));
    sim.step();
  }
  const { Transform } = sim.c;
  return Array.from(query(sim.world, [Transform])).flatMap((e: number) => [Transform.x[e]!, Transform.z[e]!, Transform.rot[e]!]);
}

describe('simulation determinism', () => {
  it('same seed + same commands → identical world after 600 ticks', () => {
    expect(run(42, 600)).toEqual(run(42, 600));
  });
  it('a different seed gives a different world', () => {
    expect(run(42, 600)).not.toEqual(run(43, 600));
  });
  it('two simulations never share component data', () => {
    const a = new Simulation(1),
      b = new Simulation(1);
    const pa = registerPlayer(a, PLAYER),
      pb = registerPlayer(b, PLAYER);
    for (let t = 0; t < 20; t++) {
      a.commands.push('player/input', input(1, 0));
      a.step();
      b.step();
    }
    expect(a.c.Transform.x[pa.eid]).toBeGreaterThan(2);
    expect(b.c.Transform.x[pb.eid]).toBe(0);
  });
  it('rejects duplicate system names', () => {
    const sim = new Simulation(1);
    sim.addSystem('a', () => {});
    expect(() => sim.addSystem('a', () => {})).toThrow(/twice/);
  });
});
