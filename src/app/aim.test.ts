import { describe, expect, it } from 'vitest';
import { CONTENT } from '../content';
import { getCombat } from '../sim/combat';
import { registerPlayer } from '../sim/player';
import { Simulation } from '../sim/simulation';
import { getZombies } from '../sim/zombies';
import { aimAssist } from './aim';

function scene(zs: [number, number][]) {
  const sim = new Simulation(3);
  const p = registerPlayer(sim, CONTENT, { x: 0, z: 0 });
  const combat = getCombat(sim, CONTENT);
  const zombies = getZombies(sim, CONTENT);
  const ids = zs.map(([x, z]) => zombies.spawn('walker', x, z, 0.1));
  sim.c.Transform.rot[p.eid] = 0; // facing +z
  sim.step(); // the agent grid is built after movement
  for (const [i, id] of ids.entries()) {
    sim.c.Transform.x[id] = zs[i]![0];
    sim.c.Transform.z[id] = zs[i]![1];
  }
  sim.step();
  return { sim, p, combat, ids };
}

describe('aim assist (M1)', () => {
  it('picks the nearest living zombie in the front cone, within reach', () => {
    const { sim, p, combat } = scene([
      [0.4, 2.5],
      [0, 1.6],
      [0, -1], // behind
      [5, 0.5], // out of the cone
    ]);
    const d = aimAssist(sim, combat, p.eid, 3);
    expect(d).not.toBeNull();
    expect(d!.z).toBeGreaterThan(0.95); // the one straight ahead at 1.6 m
  });

  it('returns null when nothing is in front or in reach (the swing goes where Rook faces)', () => {
    const { sim, p, combat } = scene([
      [0, -1.5],
      [0, 9],
    ]);
    expect(aimAssist(sim, combat, p.eid, 3)).toBeNull();
  });
});
