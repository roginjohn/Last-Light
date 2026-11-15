import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { registerBase } from '../../src/sim/base';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { registerTraps } from '../../src/sim/traps';
import { getZombies } from '../../src/sim/zombies';

/** Rook at home with traps and progression: how a zombie dies decides its XP, never its drop (audit, B23/B20). */
function game() {
  const sim = new Simulation(3);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  registerTraps(sim, CONTENT, base, inv, p);
  const prog = registerProgression(sim, CONTENT, p, inv);
  const zs = getZombies(sim, CONTENT);
  const ctx = { events: sim.events } as SimContext;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  return { sim, p, base, inv, prog, zs, ctx, step };
}

describe('deaths (audit fix): every zombie death drops; XP by cause', () => {
  it('a spike strip kill rolls the drop and gives half the XP of a kill by Rook', () => {
    const g = game();
    const deaths: string[] = [];
    g.sim.events.on('combat/death', (d) => deaths.push(d.cause));
    const brute = CONTENT.zombies.get('brute'); // always drops (chance 1)
    g.base.edit.add(g.ctx, CONTENT.structures.get('spike-strip'), 30, 12, 0);
    const e = g.zs.spawn('brute', 30, 16, 1);
    getCombat(g.sim, CONTENT).Health.hp[e] = 1; // one bite left
    g.step();
    const T = g.sim.c.Transform;
    T.x[e] = T.px[e] = 30;
    T.z[e] = T.pz[e] = 12;
    const xp = g.prog.xp();
    g.step(3);
    expect(deaths).toEqual(['trap']);
    expect(g.prog.xp() - xp).toBe(Math.round(brute.xp * CONTENT.balance.progression.trapKillShare));
    expect(g.inv.drops.length).toBe(1);
  });

  it('quiet internal deaths give no XP; a kill by Rook still gives all of it', () => {
    const g = game();
    const combat = getCombat(g.sim, CONTENT);
    const a = g.zs.spawn('walker', 40, 10, 1);
    g.step();
    const xp = g.prog.xp();
    combat.hurt({ events: g.sim.events, world: g.sim.world } as SimContext, a, 1e6);
    expect(g.prog.xp()).toBe(xp);
    const b = g.zs.spawn('walker', 30.8, 0, 1);
    g.step();
    combat.Health.hp[b] = 1;
    const ctx = { events: g.sim.events, world: g.sim.world, rng: g.sim.rng, dt: 0.05 } as unknown as SimContext;
    combat.hitOne(ctx, g.p.eid, b, {
      id: 'crowbar',
      damage: 10,
      damageType: 'blunt',
      range: 3,
      arc: 6.3,
      knockback: 0,
      stagger: 0,
      critChance: 0,
      feedback: 'small',
    });
    expect(g.prog.xp() - xp).toBe(CONTENT.zombies.get('walker').xp);
  });
});
