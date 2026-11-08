import { query } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { getCombat } from '../../src/sim/combat';
import { Simulation } from '../../src/sim/simulation';
import { registerZombies, zombieVisual } from '../../src/sim/zombies';

const GROUP = CONTENT.spawns.get('street-demo');

describe('zombies from content', () => {
  it('spawns every member of a spawn group with stats from its data', () => {
    const sim = new Simulation(3);
    const { Zombie, spawned } = registerZombies(sim, CONTENT, ['street-demo']);
    expect(spawned).toHaveLength(GROUP.members.length);
    GROUP.members.forEach((m, i) => {
      const eid = spawned[i]!;
      const def = CONTENT.zombies.get(m.zombie);
      expect(sim.c.Visual.kind[eid]).toBe(zombieVisual(def.id));
      expect(getCombat(sim, CONTENT).Health.hp[eid]).toBe(def.health);
      expect(CONTENT.zombies.all[Zombie.type[eid]!]).toBe(def);
      expect([sim.c.Transform.x[eid], sim.c.Transform.z[eid]]).toEqual([m.x, m.z]);
    });
  });

  it('shamble at the data speed and stay near home', () => {
    const sim = new Simulation(9);
    const { spawned } = registerZombies(sim, CONTENT, ['street-demo']);
    const { Transform: T, Velocity: V } = sim.c;
    const scale = CONTENT.balance.zombies.wanderSpeedScale;
    let maxDrift = 0;
    for (let t = 0; t < 1200; t++) {
      sim.step();
      GROUP.members.forEach((m, i) => {
        const e = spawned[i]!;
        expect(Math.hypot(V.x[e]!, V.z[e]!)).toBeCloseTo(CONTENT.zombies.get(m.zombie).speed * scale, 4);
        maxDrift = Math.max(maxDrift, Math.hypot(T.x[e]! - m.x, T.z[e]! - m.z));
      });
    }
    // A zombie can overshoot the leash by at most one tick of movement before turning home.
    const fastest = Math.max(...CONTENT.zombies.all.map((z) => z.speed)) * scale;
    expect(maxDrift).toBeLessThanOrEqual(GROUP.leash + fastest * 0.05 + 1e-4);
    expect(maxDrift).toBeGreaterThan(0.5); // they do move
  });

  it('is deterministic and despawns cleanly', () => {
    const positions = (seed: number) => {
      const sim = new Simulation(seed);
      registerZombies(sim, CONTENT, ['street-demo']);
      for (let t = 0; t < 300; t++) sim.step();
      const T = sim.c.Transform;
      return Array.from(query(sim.world, [T])).flatMap((e: number) => [T.x[e]!, T.z[e]!]);
    };
    expect(positions(5)).toEqual(positions(5));

    const sim = new Simulation(1);
    const { spawned } = registerZombies(sim, CONTENT, ['street-demo']);
    sim.despawn(spawned[0]!);
    sim.despawn(spawned[0]!); // twice is harmless
    expect(sim.entityCount()).toBe(GROUP.members.length - 1);
    sim.step();
  });

  it('rejects an unknown spawn group', () => {
    expect(() => registerZombies(new Simulation(1), CONTENT, ['nowhere'])).toThrow(/Unknown spawns "nowhere"/);
  });
});
