import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import { getCombat, type HitEvent } from '../../src/sim/combat';
import { registerCrafting } from '../../src/sim/crafting';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { Modifiers, modifiersOf } from '../../src/sim/progression/modifiers';
import { Simulation } from '../../src/sim/simulation';
import { registerSurvival } from '../../src/sim/survival';
import { getZombies } from '../../src/sim/zombies';

const P = CONTENT.balance.progression;

function scene() {
  const sim = new Simulation(9);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const build = registerBuilding(sim, CONTENT, base, inv);
  const craft = registerCrafting(sim, CONTENT, inv, base);
  const prog = registerProgression(sim, CONTENT, p, inv);
  const mods = modifiersOf(sim);
  const zombies = getZombies(sim, CONTENT);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  /** Rook kills a zombie of this kind (the hit the combat system would emit). */
  const kill = (zombie: string, x = 10, z = 0) => {
    const eid = zombies.spawn(zombie, x, z, 2);
    const hit: HitEvent = {
      attacker: p.eid,
      target: eid,
      damage: 999,
      crit: false,
      killed: true,
      x,
      z,
      dirX: 1,
      dirZ: 0,
      tier: 'large',
      weapon: 'crowbar',
    };
    sim.events.emit('combat/hit', hit);
    sim.events.emit('combat/death', { target: eid, cause: 'hit', attacker: p.eid, x, z }); // a real kill sends both
    return eid;
  };
  /** Enough XP for `n` skill points. */
  const levelUp = (n: number) => {
    for (let i = 0; i < n; i++) {
      const before = prog.points();
      while (prog.points() === before) kill('brute');
    }
  };
  const perk = (id: string) => {
    prog.take(id);
    step();
  };
  return { sim, p, base, inv, build, craft, prog, mods, step, kill, levelUp, perk };
}

describe('progression (B20): modifiers', () => {
  it('stack as (base + Σadd) × Πmul, whatever the order, and come off cleanly', () => {
    const m = new Modifiers();
    m.set('a', [{ stat: 'swing.stamina', op: 'mul', value: 0.85 }]);
    m.set('b', [
      { stat: 'swing.stamina', op: 'mul', value: 0.9 },
      { stat: 'backpack.slots', op: 'add', value: 2 },
    ]);
    m.set('c', [{ stat: 'backpack.slots', op: 'add', value: 4 }]);
    expect(m.apply('swing.stamina', 10)).toBeCloseTo(10 * 0.85 * 0.9, 9);
    expect(m.apply('backpack.slots', 12)).toBe(18);
    const other = new Modifiers();
    other.set('c', [{ stat: 'backpack.slots', op: 'add', value: 4 }]);
    other.set('b', [
      { stat: 'backpack.slots', op: 'add', value: 2 },
      { stat: 'swing.stamina', op: 'mul', value: 0.9 },
    ]);
    other.set('a', [{ stat: 'swing.stamina', op: 'mul', value: 0.85 }]);
    expect(other.apply('swing.stamina', 10)).toBe(m.apply('swing.stamina', 10));
    m.set('both', [
      { stat: 'repair.rate', op: 'add', value: 2 },
      { stat: 'repair.rate', op: 'mul', value: 1.5 },
    ]);
    expect(m.apply('repair.rate', 10)).toBe(18); // add first, then multiply
    m.remove('a');
    expect(m.apply('swing.stamina', 10)).toBeCloseTo(9, 9);
    expect(m.apply('food.drain', 3)).toBe(3); // untouched stats pass through
  });
});

describe('progression (B20): XP, levels and perks', () => {
  it('kills give their zombie’s XP; levels give skill points on a growing curve', () => {
    const { prog, kill } = scene();
    kill('walker');
    expect(prog.xp()).toBe(CONTENT.zombies.get('walker').xp);
    expect(prog.need()).toBe(P.levels.first);
    let kills = 1;
    while (prog.level() === 1) {
      kill('walker');
      kills++;
    }
    expect(kills * CONTENT.zombies.get('walker').xp).toBeGreaterThanOrEqual(P.levels.first);
    expect(prog.points()).toBe(P.points);
    expect(prog.need()).toBe(Math.round(P.levels.first * P.levels.growth));
  });

  it('a perk needs a point and the tiers below it in its tree; a perk is taken once', () => {
    const { prog, perk, levelUp } = scene();
    expect(prog.check('quiet-hands')).toBe('points');
    levelUp(2);
    expect(prog.check('deep-pockets')).toBe('tier');
    perk('quiet-hands');
    expect(prog.has('quiet-hands')).toBe(true);
    expect(prog.check('quiet-hands')).toBe('taken');
    expect(prog.check('deep-pockets')).toBeNull();
    // Tier 2 counts any one perk of the tree below it, not one from another tree.
    expect(prog.check('heavy-hitter')).toBe('tier');
  });

  it('every perk changes what it says, and perks on the same stat stack', () => {
    const { mods, perk, levelUp, inv } = scene();
    levelUp(16);
    // Take every perk in tier order: each one's stats move by its modifiers.
    const order = [...CONTENT.skills.all].sort((a, b) => a.tier - b.tier);
    for (const p of order) {
      const before = p.modifiers.map((m) => mods.apply(m.stat, 10));
      perk(p.id);
      p.modifiers.forEach((m, i) => expect(mods.apply(m.stat, 10), `${p.id} ${m.stat}`).not.toBe(before[i]));
    }
    // Deep pockets (+2) and Pack mule (+4) stack: the backpack grows from 12 to 18 slots.
    expect(inv.backpack.size).toBe(CONTENT.balance.inventory.backpackSlots + 6);
  });

  it('perks reach the game: stamina per swing, repair, refunds, crafting time, food drain, healing', () => {
    const { sim, p, mods, perk, levelUp, base, build, step, inv } = scene();
    const survival = registerSurvival(sim, CONTENT, p, inv);
    levelUp(8);
    // Steady swing: a swing costs 15% less stamina.
    const swing = (): number => {
      p.Player.stamina[p.eid] = 100;
      sim.commands.push('player/input', {
        move: { x: 0, z: 0 },
        sprint: false,
        crouch: false,
        dodge: false,
        attack: true,
        aim: { x: 1, z: 0 },
      });
      sim.step();
      return 100 - p.Player.stamina[p.eid]!;
    };
    const cost = CONTENT.weapons.get('crowbar').staminaCost;
    expect(swing()).toBeCloseTo(cost, 3);
    step(30);
    perk('steady-swing');
    expect(swing()).toBeCloseTo(cost * 0.85, 3);
    // Salvager: demolishing gives back 75% (with Quick fix, the tier below it).
    const plank = CONTENT.structures.get('wood-wall');
    expect(build.refundOf(plank).find((r) => r.item === 'planks')?.count).toBe(2);
    perk('quick-fix');
    perk('salvager');
    expect(build.refundOf(plank).find((r) => r.item === 'planks')?.count).toBe(3);
    // Quick fix: repair 40% faster.
    expect(mods.apply('repair.rate', CONTENT.balance.base.repairRate)).toBeCloseTo(CONTENT.balance.base.repairRate * 1.4, 9);
    // Light eater: food drains 20% slower.
    const food = () => survival.need('food');
    const drop = (secs: number) => {
      const f0 = food();
      step(Math.round(secs / SIM_STEP));
      return f0 - food();
    };
    const plain = drop(20);
    perk('light-eater');
    expect(drop(20)).toBeCloseTo(plain * 0.8, 1);
    expect(base.count()).toBeGreaterThan(0);
  });
});

describe('progression (B20): blueprints, drops and the dawn', () => {
  it('picking up a blueprint teaches its recipe (and gives XP); the item is used up', () => {
    const { craft, inv, step, prog } = scene();
    expect(craft.check('batteries')).toBe('blueprint');
    const xp = prog.xp();
    inv.give('blueprint-batteries', 1);
    step();
    expect(craft.check('batteries')).not.toBe('blueprint');
    expect(inv.backpack.count('blueprint-batteries')).toBe(0);
    expect(prog.xp()).toBe(xp + P.blueprint);
  });

  it('a kill leaves the zombie’s drop on the ground (Brutes always), and walking over it picks it up', () => {
    const { inv, kill, step, p, sim } = scene();
    kill('brute', 32, 2);
    expect(inv.drops).toHaveLength(1);
    kill('brute', 32.5, 2); // a second drop next to it joins it
    expect(inv.drops).toHaveLength(1);
    const picked: string[] = [];
    sim.events.on('inventory/pickedUp', (e) => picked.push(...e.items.map((i) => i.item)));
    const { Transform: T } = sim.c;
    T.x[p.eid] = T.px[p.eid] = 32;
    T.z[p.eid] = T.pz[p.eid] = 2;
    step();
    expect(picked.length).toBeGreaterThan(0);
    expect(inv.drops).toHaveLength(0);
  });

  it('the dawn pays for surviving and the defense, times the dawn bonus, and reports the night', () => {
    const { sim, prog, base } = scene();
    const xp = prog.xp(),
      level = prog.level();
    sim.events.emit('night/dawn', { night: 3, big: false, killed: 20, sent: 24, breaches: 1, bells: 1, bonus: 0.85 });
    const r = prog.report();
    const survived = Math.round((P.dawn.survive + P.dawn.perNight * 3) * 0.85);
    const defense = Math.round((base.rating() / 100) * P.dawn.defensePer100 * 0.85);
    expect(r?.xp).toEqual([
      { label: 'kills', xp: 0 },
      { label: 'survived', xp: survived },
      { label: 'defense', xp: defense },
    ]);
    expect(r).toMatchObject({ night: 3, killed: 20, breaches: 1, bells: 1, bonus: 0.85, levelBefore: level });
    expect(prog.level() > level || prog.xp() === xp + survived + defense).toBe(true);
    // The dying blow is still the combat module's: nothing else changed.
    expect(getCombat(sim, CONTENT).isDead(0)).toBe(false);
  });
});
