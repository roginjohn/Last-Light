import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { EQUIP_SLOTS } from '../../src/content/schemas';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getPerception } from '../../src/sim/ai/senses';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const TOOL = EQUIP_SLOTS.indexOf('tool');
type Input = { x?: number; z?: number; sprint?: boolean; crouch?: boolean; interact?: boolean };

/** Rook at the origin with the starting kit (the flashlight is worn) and the stealth module. */
function scene(seed = 3) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 0, z: 0 });
  const inv = registerInventory(sim, CONTENT, p, { stash: false });
  const zs = getZombies(sim, CONTENT);
  const st = registerStealth(sim, CONTENT, p, inv);
  const events: string[] = [];
  sim.events.on('stealth/takedown', () => events.push('takedown'));
  sim.events.on('stealth/flashlight', (e) => events.push(`light:${e.on}:${e.why}`));
  let crouched = false;
  const step = (seconds: number, i: Input = {}) => {
    for (let t = 0; t < Math.round(seconds / SIM_STEP); t++) {
      // Crouch is a toggle press: send one only when the wanted state changes.
      const toggle = (i.crouch ?? false) !== crouched;
      crouched = i.crouch ?? false;
      sim.commands.push('player/input', {
        move: { x: i.x ?? 0, z: i.z ?? 0 },
        sprint: i.sprint ?? false,
        crouch: toggle && t === 0,
        dodge: false,
        interact: i.interact ?? false,
      });
      sim.step();
    }
  };
  /** A zombie at (x, z) facing `rot` (0 = +z), wandering on a short leash. */
  const zombie = (id: string, x: number, z: number, rot: number) => {
    const e = zs.spawn(id, x, z, 0.5);
    sim.c.Transform.rot[e] = rot;
    return e;
  };
  return { sim, p, inv, st, zs, events, step, zombie, combat: getCombat(sim, CONTENT) };
}

describe('noise (B15)', () => {
  it('footsteps: walking is a little noise, sprinting a lot, crouching none', () => {
    const { st, step } = scene();
    step(0.6, { x: 1, crouch: true });
    expect(st.loudness()).toBe(0);
    step(0.6, { x: 1 });
    expect(st.loudness()).toBe(CONTENT.balance.stealth.walkNoise);
    step(0.6, { x: 1, sprint: true });
    expect(st.loudness()).toBe(CONTENT.balance.ai.sprintNoise);
    step(1);
    expect(st.loudness()).toBe(0); // standing still
  });

  it('a zombie behind a wall hears Rook sprint past ("?"), not walk or creep past', () => {
    for (const [input, heard] of [
      [{ x: 1, crouch: true }, 0],
      [{ x: 1 }, 0],
      [{ x: 1, sprint: true }, 1],
    ] as const) {
      const { sim, zs, step, zombie } = scene();
      sim.collision.addBox({ x: 0, z: 3, hw: 8, hd: 0.2, rot: 0 }); // blocks sight, not sound
      const z = zombie('walker', 0, 6, 0);
      step(1, input);
      expect(zs.brain.awareness(z), JSON.stringify(input)).toBe(heard);
    }
  });
});

describe('takedowns (B15)', () => {
  it('a crouching Rook right behind an unaware walker takes it down silently', () => {
    const { st, step, zombie, combat, events, zs } = scene();
    const z = zombie('walker', 0, 1.3, 0); // faces away from Rook
    const other = zombie('walker', 0, 7, Math.PI / 2); // nearby, would hear a fight
    step(0.1, { crouch: true });
    expect(st.takedownTarget()).toBe(z);
    step(0.1, { crouch: true, interact: true });
    expect(combat.isDead(z)).toBe(true);
    expect(events).toContain('takedown');
    step(0.5, { crouch: true });
    expect(zs.brain.awareness(other)).toBe(0); // no noise
  });

  it('never a Brute, a zombie facing Rook, one that has noticed him, or a night hunter', () => {
    const cases: [string, number, (s: ReturnType<typeof scene>, e: number) => void][] = [
      ['brute', 0, () => {}],
      ['walker', Math.PI, () => {}], // facing him
      ['walker', 0, (s, e) => s.zs.brain.alert(e)], // a night hunter
    ];
    for (const [id, rot, prep] of cases) {
      const s = scene();
      const e = s.zombie(id, 0, 1.3, rot);
      prep(s, e);
      s.step(0.2, { crouch: true });
      expect(s.st.takedownTarget(), `${id} ${rot}`).toBe(-1);
      s.step(0.1, { crouch: true, interact: true });
      expect(s.combat.isDead(e)).toBe(false);
    }
  });

  it('standing up close, the zombie notices Rook ("!") and the chance is gone', () => {
    const { st, zs, step, zombie } = scene();
    const z = zombie('walker', 0, 1.3, 0);
    step(1);
    expect(zs.brain.awareness(z)).toBe(2);
    expect(st.takedownTarget()).toBe(-1);
  });
});

describe('light (B15)', () => {
  it('the flashlight lights a cone that slows zombies in it, and drinks its battery', () => {
    const { sim, st, step, inv } = scene();
    expect(st.flashlight()).toMatchObject({ worn: true, on: false, charge: 1 });
    sim.commands.push('stealth/flashlight', {});
    step(10);
    expect(st.flashlight().on).toBe(true);
    expect(st.flashlight().charge).toBeCloseTo(1 - 10 / CONTENT.items.get('flashlight').charge!, 2);
    expect(st.inBeam(0, 8)).toBe(true); // Rook faces +z at the start
    expect(st.inBeam(0, -8)).toBe(false); // behind him
    expect(st.inBeam(0, 20)).toBe(false); // too far
    expect(getPerception(sim).slowAt(0, 8)).toBe(CONTENT.balance.stealth.flashlight.slow);
    // A spare battery goes in when it runs flat; with none left it goes out.
    inv.give('battery', 1);
    const s = inv.equipment.slots[TOOL]!;
    s.durability = 0.04;
    step(0.2);
    expect(st.flashlight().on).toBe(true);
    expect(inv.backpack.count('battery')).toBe(0);
    s.durability = 0.04;
    step(0.2);
    expect(st.flashlight()).toMatchObject({ on: false, charge: 0 });
  });

  it('without a flashlight worn it goes out; with a flat one and no batteries it won’t turn on', () => {
    const { sim, st, step, inv, events } = scene();
    sim.commands.push('stealth/flashlight', { on: true });
    step(0.1);
    inv.equipment.slots[TOOL] = null;
    step(0.1);
    expect(events).toContain('light:false:removed');
    inv.equipment.slots[TOOL] = { item: 'flashlight', count: 1, durability: 0 };
    sim.commands.push('stealth/flashlight', { on: true });
    step(0.1);
    expect(st.flashlight().on).toBe(false);
    expect(events).toContain('light:false:noBattery');
  });

  it('at night zombies see an unlit Rook from much closer; his own light gives him away', () => {
    const { sim, step } = scene();
    registerClock(sim, CONTENT).jumpTo('night');
    step(0.1);
    expect(getPerception(sim).visibility(0, 0)).toBe(CONTENT.balance.stealth.darkness.night);
    sim.commands.push('stealth/flashlight', { on: true });
    step(0.1);
    expect(getPerception(sim).visibility(0, 0)).toBe(1);
  });
});
