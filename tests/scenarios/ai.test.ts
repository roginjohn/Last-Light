import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT, type Content } from '../../src/content';
import { Registry } from '../../src/content/registry';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { AiState } from '../../src/sim/ai/brain';
import { getCombat } from '../../src/sim/combat';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerZombies } from '../../src/sim/zombies';

const STREET = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));
const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };

/** Content with one extra spawn group. */
function withGroup(id: string, members: { zombie: string; x: number; z: number }[], leash = 1): Content {
  return { ...CONTENT, spawns: new Registry('spawns', [...CONTENT.spawns.all, { id, leash, members, scatter: [] }]) };
}

function scene(members: { zombie: string; x: number; z: number }[], opts: { street?: boolean; player?: { x: number; z: number } } = {}) {
  const content = withGroup('test', members);
  const sim = new Simulation(7);
  if (opts.street) sim.collision.addBoxes(STREET);
  const p = registerPlayer(sim, content, opts.player ?? { x: 0, z: 2.2 });
  const z = registerZombies(sim, content, ['test']);
  const combat = getCombat(sim, content);
  const run = (seconds: number, each?: (t: number) => void) => {
    for (let t = 0; t < seconds / SIM_STEP; t++) {
      sim.commands.push('player/input', idle);
      each?.(t);
      sim.step();
    }
  };
  return { sim, p, z, combat, run };
}
const dist = (sim: Simulation, a: number, b: number) =>
  Math.hypot(sim.c.Transform.x[a]! - sim.c.Transform.x[b]!, sim.c.Transform.z[a]! - sim.c.Transform.z[b]!);

describe('zombie AI (B09)', () => {
  it('sees Rook, chases and attacks; a claw costs health', () => {
    const { sim, p, z, combat, run } = scene([{ zombie: 'walker', x: 0, z: 10 }]);
    sim.c.Transform.rot[z.spawned[0]!] = Math.PI; // facing Rook (−z)
    run(1);
    expect(z.brain.bb.state[z.spawned[0]!]).toBe(AiState.Chase);
    run(8);
    expect(dist(sim, p.eid, z.spawned[0]!)).toBeLessThan(1.6);
    expect(combat.Health.hp[p.eid]!).toBeLessThan(CONTENT.balance.player.maxHealth);
  });

  it('a well-timed dodge makes the claw miss (invulnerability frames); standing still gets hit', () => {
    const walker = CONTENT.zombies.get('walker');
    const lead = Math.round((walker.attackWindup - CONTENT.balance.player.dodgeIframes / 2) / SIM_STEP); // dodge into the swing
    const fight = (dodge: boolean) => {
      const { sim, p, z, combat, run } = scene([{ zombie: 'walker', x: 0, z: 3.5 }]);
      sim.c.Transform.rot[z.spawned[0]!] = Math.PI;
      let dodgeAt = -1,
        attacks = 0;
      sim.events.on('ai/attack', (e) => {
        if (!e.start) return;
        attacks++;
        dodgeAt = sim.tick + lead;
      });
      run(5, () => {
        if (dodge && sim.tick === dodgeAt) sim.commands.push('player/input', { ...idle, dodge: true });
      });
      return { attacks, hp: combat.Health.hp[p.eid]! };
    };
    const dodged = fight(true),
      stood = fight(false);
    expect(dodged.attacks).toBeGreaterThan(0);
    expect(dodged.hp).toBe(CONTENT.balance.player.maxHealth);
    expect(stood.hp).toBeLessThan(CONTENT.balance.player.maxHealth);
  });

  it('crouching keeps Rook unseen at a distance a standing Rook would be spotted', () => {
    const standing = scene([{ zombie: 'walker', x: 0, z: 12 }]);
    standing.sim.c.Transform.rot[standing.z.spawned[0]!] = Math.PI;
    standing.run(1);
    expect(standing.z.brain.bb.seeing[standing.z.spawned[0]!]).toBe(1);
    const crouched = scene([{ zombie: 'walker', x: 0, z: 12 }]);
    crouched.sim.c.Transform.rot[crouched.z.spawned[0]!] = Math.PI;
    crouched.sim.commands.push('player/input', { ...idle, crouch: true });
    crouched.sim.step();
    crouched.run(1);
    expect(crouched.z.brain.bb.seeing[crouched.z.spawned[0]!]).toBe(0);
  });

  it('does not see through walls, but comes to investigate a noise', () => {
    const { sim, z, run } = scene([{ zombie: 'walker', x: 0, z: 10 }]);
    sim.collision.addBox({ x: 0, z: 6, hw: 6, hd: 0.3, rot: 0 });
    sim.c.Transform.rot[z.spawned[0]!] = Math.PI;
    run(1);
    expect(z.brain.bb.seeing[z.spawned[0]!]).toBe(0);
    z.brain.noise.emit(5, 8, 10, sim.tick * SIM_STEP); // something loud by the wall's end
    run(1);
    expect(z.brain.bb.state[z.spawned[0]!]).toBe(AiState.Investigate);
  });

  it('far away (simulation LOD) zombies just wander', () => {
    const { z, run } = scene([{ zombie: 'runner', x: 0, z: CONTENT.balance.ai.lodFar + 10 }]);
    run(2);
    expect(z.brain.bb.lod[z.spawned[0]!]).toBe(2);
    expect(z.brain.bb.state[z.spawned[0]!]).toBe(0);
  });

  it('runners approach from the flank, not head-on', () => {
    const { sim, z, run } = scene([{ zombie: 'runner', x: 0, z: 18 }]);
    const r = z.spawned[0]!;
    sim.c.Transform.rot[r] = Math.PI;
    let maxSide = 0;
    run(2.5, () => (maxSide = Math.max(maxSide, Math.abs(sim.c.Transform.x[r]!))));
    expect(maxSide).toBeGreaterThan(0.8); // swung out to the side on the way in
  });
});

describe('going down and getting up (B09 placeholder until B14)', () => {
  it('after Rook is downed he gets up at the spawn, briefly immune, and the crowd has lost track of him', () => {
    const P = CONTENT.balance.player;
    const { sim, p, z, combat, run } = scene([
      { zombie: 'walker', x: 0.8, z: 2.2 },
      { zombie: 'walker', x: -0.8, z: 2.2 },
    ]);
    combat.Health.hp[p.eid] = 1;
    let downs = 0,
      ups = 0;
    sim.events.on('combat/hit', (e) => void (e.killed && e.target === p.eid && downs++));
    sim.events.on('player/respawned', () => ups++);
    run(P.respawnTime + 2);
    expect(downs).toBe(1);
    expect(ups).toBe(1);
    expect(combat.Health.hp[p.eid]).toBe(P.maxHealth);
    expect(combat.Defense.immune[p.eid]).toBe(1); // grace period
    expect(z.spawned.every((e) => z.brain.bb.target[e] === 0 || z.brain.bb.seeing[e] === 1)).toBe(true);
    run(P.respawnGrace + 0.5);
    expect(combat.Defense.immune[p.eid]).toBe(0);
  });
});

describe('flow-field crowd on the real street (B09 test)', () => {
  it('100 agents reach the goal with no stuck agents after 60 s', () => {
    const members = Array.from({ length: 100 }, (_, i) => {
      const a = (i / 100) * Math.PI * 2;
      const r = 22 + (i % 5) * 3;
      return { zombie: 'walker', x: Math.cos(a) * r, z: 2 + Math.sin(a) * r };
    });
    const { sim, p, z, combat, run } = scene(members, { street: true });
    const T = sim.c.Transform;
    run(60, () => {
      // The whole crowd knows where Rook is (as on a night wave), and he can't die.
      for (const e of z.spawned) {
        z.brain.bb.target[e] = 1;
        z.brain.bb.seenAt[e] = sim.tick * SIM_STEP;
      }
      combat.Health.hp[p.eid] = 1e9;
    });
    const far = z.spawned.filter((e) => Math.hypot(T.x[e]! - T.x[p.eid]!, T.z[e]! - T.z[p.eid]!) > 7);
    expect(far.map((e) => `${e}@${T.x[e]!.toFixed(1)},${T.z[e]!.toFixed(1)}`)).toEqual([]);
    expect(z.brain.stats.flowBuilds()).toBeGreaterThan(0);
  });

  it('300 aware zombies on the street stay inside the 4 ms per-tick budget', () => {
    const members = Array.from({ length: 300 }, (_, i) => ({
      zombie: i % 10 === 0 ? 'runner' : 'walker',
      x: -35 + (i % 60) * 1.2,
      z: -3 + Math.floor(i / 60) * 1.4,
    }));
    const { sim, z, combat, p, run } = scene(members, { street: true, player: { x: 0, z: 8 } });
    const aware = () => {
      for (const e of z.spawned) {
        z.brain.bb.target[e] = 1;
        z.brain.bb.seenAt[e] = sim.tick * SIM_STEP;
      }
      combat.Health.hp[p.eid] = 1e9;
    };
    run(2, aware); // warm up
    const t0 = performance.now();
    run(10, aware);
    const msPerTick = (performance.now() - t0) / (10 / SIM_STEP);
    expect(msPerTick).toBeLessThan(4);
  });
});
