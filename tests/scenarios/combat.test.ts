import { addComponent, hasComponent } from 'bitecs';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getCombat, weaponStats, type HitEvent, type StrikeStats } from '../../src/sim/combat';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerZombies } from '../../src/sim/zombies';

const RULES = CONTENT.balance.combat;
const CROWBAR = CONTENT.weapons.get('crowbar');

/** A sim with an attacker at the origin facing +x and target dummies. */
function arena(targets: { x: number; z: number; hp?: number; armor?: number; resist?: number }[]) {
  const sim = new Simulation(1);
  const combat = getCombat(sim, CONTENT);
  const { Velocity, Body } = sim.c;
  const attacker = sim.spawn(0, 0, 0, Math.PI / 2);
  addComponent(sim.world, attacker, Body);
  Body.radius[attacker] = 0.3;
  const ids = targets.map((t) => {
    const e = sim.spawn(t.x, 0, t.z);
    addComponent(sim.world, e, Velocity);
    addComponent(sim.world, e, Body);
    Body.radius[e] = 0.3;
    combat.makeHittable(e, t.hp ?? 100, t.armor ?? 0, t.resist ?? 0);
    return e;
  });
  sim.step(); // index everyone in the agent grid
  const hits: HitEvent[] = [];
  const objects = new Set<HitEvent>();
  sim.events.on('combat/hit', (e) => {
    objects.add(e);
    hits.push({ ...e });
  });
  const swing = (w: StrikeStats, dirX = 1, dirZ = 0) => {
    let n = 0;
    sim.addSystem(`swing-${sim.tick}`, (ctx) => {
      if (n++ === 0) combat.strike(ctx, attacker, dirX, dirZ, w);
    });
    sim.step();
  };
  return { sim, combat, attacker, ids, hits, objects, swing };
}
const stats = (over: Partial<StrikeStats> = {}): StrikeStats => ({ ...weaponStats(CONTENT, 'crowbar'), critChance: 0, ...over });

describe('damage pipeline (B08)', () => {
  it('base damage, armor, blunt armor-piercing and crits', () => {
    const { ids, hits, swing, combat } = arena([{ x: 1, z: 0, armor: 0.5 }]);
    swing(stats());
    const blunt = CROWBAR.damage * (1 - 0.5 * (1 - RULES.bluntArmorPierce));
    expect(hits[0]!.damage).toBeCloseTo(blunt, 4);
    swing(stats({ damageType: 'edged' }));
    expect(hits[1]!.damage).toBeCloseTo(CROWBAR.damage * 0.5, 4);
    swing(stats({ critChance: 1 }));
    expect(hits[2]!.crit).toBe(true);
    expect(hits[2]!.damage).toBeCloseTo(blunt * RULES.critMultiplier, 4);
    expect(combat.Health.hp[ids[0]!]).toBeCloseTo(100 - blunt - CROWBAR.damage * 0.5 - blunt * RULES.critMultiplier, 3);
  });

  it('hits everything in the arc and range, and nothing behind or too far', () => {
    const { ids, hits, swing } = arena([
      { x: 1.2, z: 0.3 }, // in front
      { x: 1, z: -0.8 }, // in front, inside a 100° arc
      { x: -1, z: 0 }, // behind
      { x: CROWBAR.range + 0.5, z: 0 }, // too far (beyond range + body radius)
    ]);
    swing(stats());
    expect(hits.map((h) => h.target).sort()).toEqual([ids[0], ids[1]].sort());
  });

  it('knockback (resisted by Brutes), stagger and death; bodies stop blocking', () => {
    const { sim, ids, hits, swing, combat } = arena([
      { x: 1, z: 0, hp: 10 },
      { x: 0, z: 1, resist: 1 },
    ]);
    swing(stats({ damage: 30 }), 1, 0);
    expect(hits[0]!.killed).toBe(true);
    expect(hits[0]!.tier).toBe('large'); // a kill is one feedback tier bigger
    expect(combat.isDead(ids[0]!)).toBe(true);
    expect(hasComponent(sim.world, ids[0]!, sim.c.Body)).toBe(false);

    swing(stats({ damage: 1 }), 0, 1);
    expect(combat.Knockback.time[ids[1]!]).toBe(0); // fully resisted: no push
    expect(combat.Stagger.time[ids[1]!]).toBeGreaterThan(0);
    const z0 = sim.c.Transform.z[ids[1]!]!;
    sim.step();
    expect(sim.c.Transform.z[ids[1]!]).toBe(z0); // staggered: doesn't move
  });

  it('knockback pushes a normal target the weapon distance', () => {
    const { sim, ids, swing } = arena([{ x: 1, z: 0 }]);
    const x0 = sim.c.Transform.x[ids[0]!]!;
    swing(stats({ damage: 1 }));
    for (let i = 0; i < 10; i++) sim.step();
    expect(sim.c.Transform.x[ids[0]!]! - x0).toBeCloseTo(CROWBAR.knockback, 1);
  });

  it('corpses are cleared after they linger', () => {
    const { sim, ids, swing } = arena([{ x: 1, z: 0, hp: 1 }]);
    swing(stats());
    for (let i = 0; i < Math.ceil(RULES.corpseLinger / SIM_STEP) + 2; i++) sim.step();
    expect(sim.entityCount()).toBe(1); // only the attacker left
    expect(ids).toHaveLength(1);
  });

  it('reuses one event object for every hit (nothing allocated per hit)', () => {
    const { objects, swing } = arena([
      { x: 1, z: 0, hp: 1000 },
      { x: 1, z: 0.4, hp: 1000 },
    ]);
    for (let i = 0; i < 50; i++) swing(stats({ knockback: 0 }));
    expect(objects.size).toBe(1);
  });
});

describe('Rook swings (B08)', () => {
  const input = (attack: boolean, aim = { x: 0, z: 0 }, dodge = false) => ({
    move: { x: 0, z: 0 },
    sprint: false,
    crouch: false,
    dodge,
    attack,
    aim,
  });
  const setup = () => {
    const sim = new Simulation(2);
    const p = registerPlayer(sim, CONTENT);
    const hits: HitEvent[] = [];
    sim.events.on('combat/hit', (e) => hits.push({ ...e }));
    return { sim, p, hits };
  };

  it('hits on the impact frame (after the wind-up), costs stamina, faces the aim, wears the weapon', () => {
    const { sim, p, hits } = setup();
    const z = registerZombies(sim, CONTENT, ['arena']).spawned[0]!; // walker at (1.1, -1.1)
    sim.c.Transform.x[z] = 1.2;
    sim.c.Transform.z[z] = 0;
    sim.step();
    sim.commands.push('player/input', input(true, { x: 1, z: 0 }));
    sim.step();
    expect(p.Player.state[p.eid]).toBe(PlayerState.Attack);
    expect(p.Player.stamina[p.eid]).toBeCloseTo(CONTENT.balance.player.staminaMax - CROWBAR.staminaCost, 4);
    const impactTick = Math.ceil(CROWBAR.windup / SIM_STEP - 1e-9);
    for (let t = 1; t < impactTick; t++) sim.step();
    expect(hits).toHaveLength(0); // not before the impact frame
    sim.step();
    expect(hits).toHaveLength(1);
    expect(sim.c.Transform.rot[p.eid]).toBeCloseTo(Math.PI / 2, 4); // facing +x, where it aimed
    expect(p.Attack.durability[p.eid]).toBe(CROWBAR.durability - 1);
  });

  it('a miss does not wear the weapon; a broken weapon falls back to bare hands', () => {
    const { sim, p } = setup();
    let broke = '';
    sim.events.on('combat/weaponBroke', (e) => (broke = e.weapon));
    sim.commands.push('player/input', input(true));
    for (let t = 0; t < 20; t++) sim.step();
    expect(p.Attack.durability[p.eid]).toBe(CROWBAR.durability); // swung at nothing
    const z = registerZombies(sim, CONTENT, ['arena']).spawned[0]!;
    getCombat(sim, CONTENT).Health.hp[z] = 1e9;
    p.Attack.durability[p.eid] = 1;
    sim.c.Transform.x[z] = 0;
    sim.c.Transform.z[z] = 1.1;
    sim.c.Transform.rot[p.eid] = 0; // facing +z
    sim.step();
    sim.commands.push('player/input', input(true));
    for (let t = 0; t < 20; t++) sim.step();
    expect(broke).toBe('crowbar');
    expect(p.attack.weaponId(p.eid)).toBeNull();
  });

  it('out of stamina, swings are slower instead of blocked', () => {
    const { sim, p } = setup();
    p.Player.stamina[p.eid] = 0;
    p.Player.regenWait[p.eid] = 100;
    sim.commands.push('player/input', input(true));
    sim.step();
    expect(p.Attack.scale[p.eid]).toBe(RULES.tiredSwingScale);
    let ticks = 1;
    while (p.attack.swinging(p.eid) && ticks < 200) {
      sim.step();
      ticks++;
    }
    // Whole ticks: done within two ticks of cooldown × tiredSwingScale (vs. the normal cooldown).
    expect(ticks * SIM_STEP).toBeGreaterThanOrEqual(CROWBAR.cooldown * RULES.tiredSwingScale);
    expect(ticks * SIM_STEP).toBeLessThan(CROWBAR.cooldown * RULES.tiredSwingScale + 2 * SIM_STEP);
  });

  it('a dodge can cancel the recovery but not the wind-up', () => {
    const early = setup();
    early.sim.commands.push('player/input', input(true));
    early.sim.step();
    early.sim.commands.push('player/input', input(false, undefined, true)); // during wind-up
    early.sim.step();
    expect(early.p.Player.state[early.p.eid]).toBe(PlayerState.Attack);

    const late = setup();
    late.sim.commands.push('player/input', input(true));
    for (let t = 0; t < Math.ceil(CROWBAR.windup / SIM_STEP) + 1; t++) late.sim.step();
    late.sim.commands.push('player/input', input(false, undefined, true)); // after impact
    late.sim.step();
    expect(late.p.Player.state[late.p.eid]).toBe(PlayerState.Dodge);
  });
});
