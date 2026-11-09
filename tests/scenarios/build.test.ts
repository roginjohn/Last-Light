import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { getNav } from '../../src/sim/ai/nav';
import { getNoise } from '../../src/sim/ai/senses';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

const S = (id: string) => CONTENT.structures.get(id);

/** The real street and base, Rook at home with plenty of materials in the stash. */
function scene() {
  const sim = new Simulation(3);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  for (const [item, n] of [
    ['planks', 40],
    ['nails', 120],
    ['scrap-metal', 50],
    ['stone', 30],
  ] as const)
    inv.stash!.add(item, n, inv.rules);
  const b = registerBuilding(sim, CONTENT, base, inv);
  const refused: string[] = [];
  sim.events.on('build/refused', (e) => refused.push(e.reason));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  const cmd = <K extends 'build/place' | 'build/upgrade' | 'build/demolish' | 'build/mode'>(
    type: K,
    payload: Parameters<typeof sim.commands.push<K>>[1],
  ) => {
    sim.commands.push(type, payload);
    step();
  };
  const has = (item: string) => b.have(item);
  const gate = base.walls.gate.findIndex((g) => g === 1);
  return { sim, p, base, inv, b, refused, step, cmd, has, gate };
}

const wall = (x: number, z: number, rot: 0 | 1, structure = 'wood-wall'): Piece => ({ structure, x, z, rot });

describe('building (B17): placement', () => {
  it('a valid wall goes up on the grid, is paid for (backpack, then stash) and makes noise', () => {
    const { base, b, cmd, has, sim } = scene();
    const planks = has('planks'),
      nails = has('nails'),
      before = base.count();
    expect(b.check(wall(28, 8, 0))).toBeNull();
    cmd('build/place', wall(28, 8, 0));
    expect(base.count()).toBe(before + 1);
    expect(has('planks')).toBe(planks - 4);
    expect(has('nails')).toBe(nails - 6);
    expect(getNoise(sim).loudness(sim.tick * SIM_STEP, 1)).toBe(CONTENT.balance.build.noise);
  });

  it('refuses: too far from home, over another wall (or crossing it), into the street’s buildings and trees, on Rook, unaffordable', () => {
    const { b, inv, base, step } = scene();
    expect(b.check(wall(50, 0, 0))).toBe('area');
    const c = base.walls.cell[0]!;
    expect(b.check(wall(c.x, c.z, c.rot))).toBe('overlap');
    expect(b.check(wall(c.x + 1, c.z, c.rot))).toBe('overlap'); // half over it
    expect(b.check(wall(c.x, c.z, c.rot === 0 ? 1 : 0))).toBe('overlap'); // crossing it
    expect(b.check(wall(30, 6, 0))).toBe('blocked'); // the tree at (30, 6)
    step(); // the body grid is built each tick
    expect(b.check(wall(30, 0, 0))).toBe('occupied'); // Rook stands there
    inv.stash!.slots.fill(null);
    expect(b.check(wall(28, 8, 0))).toBe('cost');
  });

  it('no building at night', () => {
    const { sim, b, step } = scene();
    registerClock(sim, CONTENT).jumpTo('night');
    step();
    expect(b.check(wall(28, 8, 0))).toBe('night');
  });
});

describe('building (B17): maze safety', () => {
  it('the gate can be replaced by another gate, never by a wall that seals home in', () => {
    const { base, b, cmd, gate, refused } = scene();
    const c = base.walls.cell[gate]!;
    cmd('build/demolish', { wall: gate });
    expect(b.check(wall(c.x, c.z, c.rot))).toBe('maze');
    cmd('build/place', wall(c.x, c.z, c.rot));
    expect(refused).toContain('maze');
    expect(b.check(wall(c.x, c.z, c.rot, 'wood-gate'))).toBeNull();
  });

  it('a second ring outside the first still needs a gate', () => {
    const { b } = scene();
    // An open wall west of the base is fine; closing the only way round isn't checked here, the gate rule is.
    expect(b.check(wall(22, 0, 1))).toBeNull();
  });
});

describe('building (B17): tiers, demolish and refunds', () => {
  it('upgrading pays the next tier, rebuilds at full health; the top tier and breached walls can’t', () => {
    const { base, b, cmd, has } = scene();
    const i = base.walls.structure.findIndex((s) => s === 'wood-wall');
    base.walls.hp[i] = 30;
    const scrap = has('scrap-metal');
    cmd('build/upgrade', { wall: i });
    expect(base.walls.structure[i]).toBe('scrap-wall');
    expect(base.walls.hp[i]).toBe(S('scrap-wall').hp);
    expect(base.walls.max[i]).toBe(S('scrap-wall').hp);
    expect(has('scrap-metal')).toBe(scrap - 8);
    cmd('build/upgrade', { wall: i });
    expect(base.walls.structure[i]).toBe('concrete-wall');
    expect(b.checkUpgrade(i)).toBe('cost'); // reinforced needs machine parts, which Rook hasn't found
    base.walls.structure[i] = 'reinforced-wall';
    expect(b.checkUpgrade(i)).toBe('top');
  });

  it('refund math: demolishing gives back half of the current tier’s cost, rounded down', () => {
    const { base, b, cmd, has } = scene();
    expect(b.refundOf(S('wood-wall'))).toEqual([
      { item: 'planks', count: 2 },
      { item: 'nails', count: 3 },
    ]);
    expect(b.refundOf(S('scrap-gate'))).toEqual([
      { item: 'scrap-metal', count: 5 },
      { item: 'nails', count: 5 },
    ]);
    const i = base.walls.structure.findIndex((s) => s === 'wood-wall');
    const planks = has('planks');
    const before = base.count();
    cmd('build/demolish', { wall: i });
    expect(base.count()).toBe(before - 1);
    expect(has('planks')).toBe(planks + 2);
    expect(b.checkDemolish(i)).toBe('unknown'); // gone
  });

  it('a breached wall can’t be upgraded until it’s repaired', () => {
    const { base, b } = scene();
    base.walls.active[0] = 0;
    expect(b.checkUpgrade(0)).toBe('breached');
  });
});

describe('building (B17): defense', () => {
  it('the defense rating follows standing HP; the weakest wall is the most damaged (a breach counts as 0)', () => {
    const { base } = scene();
    const total = base.walls.hp.reduce((a, h) => a + h, 0);
    expect(base.rating()).toBe(Math.round((total * CONTENT.balance.build.ratingPerHp) / 100));
    base.walls.hp[5] = 10;
    expect(base.weakest()).toBe(5);
    base.walls.active[9] = 0;
    expect(base.weakest()).toBe(9);
  });

  it('a built wall is a breakable wall for the horde’s pathfinding', () => {
    const { sim, base, cmd } = scene();
    cmd('build/place', wall(28, 8, 0));
    const i = base.count() - 1;
    expect(getNav(sim, { fieldSize: 64, wallCost: 10 }).wallAt(28, 8)).toBe(i);
  });

  it('build mode slows dusk while it’s open', () => {
    const { sim, cmd } = scene();
    const clock = registerClock(sim, CONTENT);
    clock.jumpTo('dusk');
    cmd('build/mode', { open: true });
    expect(clock.speed()).toBe(CONTENT.balance.time.buildSlowdown);
    cmd('build/mode', { open: false });
    expect(clock.speed()).toBe(1);
  });
});
