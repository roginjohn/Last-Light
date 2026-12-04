import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { levelOf } from '../../src/sim/base/levelHook';
import { getCombat } from '../../src/sim/combat';
import { techOf } from '../../src/sim/crafting/tech';
import { registerInventory } from '../../src/sim/inventory';
import { registerLevels, sideOf } from '../../src/sim/levels';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { rollMorning } from '../../src/sim/radio/roll';
import { Simulation, type SimContext } from '../../src/sim/simulation';
import { registerSurvivors } from '../../src/sim/survivors';
import { registerClock } from '../../src/sim/time';
import { getZombies } from '../../src/sim/zombies';

const L = CONTENT.balance.levels!;
const BASE = CONTENT.bases.get('pinewood-home');
const H = BASE.home;

/** Home on the real street: the clock, the base, building, the inventory (stash), the survivors and the levels. */
function home(seed = 4) {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, H);
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  inv.stash!.slots.fill(null);
  const b = registerBuilding(sim, CONTENT, base, inv);
  const s = registerSurvivors(sim, CONTENT, inv, base, p)!;
  const lv = registerLevels(sim, CONTENT, inv, base, p)!;
  const ctx = { events: sim.events } as SimContext;
  const T = sim.c.Transform;
  const raised: number[] = [];
  const refused: string[] = [];
  sim.events.on('levels/raised', (e) => raised.push(e.level));
  sim.events.on('levels/refused', (e) => refused.push(e.reason));
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const seconds = (t: number) => step(Math.round(t / SIM_STEP));
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  /** Holds E at the safehouse door long enough to raise the level. */
  const hold = () => {
    put(L.safehouse.door.x, L.safehouse.door.z + 0.6);
    interact = true;
    seconds(L.hold + 0.3);
    interact = false;
    step(2);
  };
  /** A piece put down at home without the checks (a row south of the yard by default). */
  let slot = 0;
  const add = (id: string, x = H.x - 8 + 2 * slot++, z = H.z + 8) => base.edit.add(ctx, CONTENT.structures.get(id), x, z, 0);
  /** Everything the next level asks: its tech, its pieces, its walls, its survivors, and its cost in the stash. */
  const meet = () => {
    const l = lv.next()!;
    for (const t of l.needs.tech) techOf(sim, CONTENT).add(t);
    for (const pc of l.needs.pieces)
      for (let i = lv.needs().find((n) => n.what === pc.structure)!.have; i < pc.count; i++) add(pc.structure);
    if (l.needs.walls) {
      const tier = CONTENT.structures.all.find((x) => x.kind === 'wall' && x.tier === l.needs.walls!.tier)!;
      for (let i = 0; i < l.needs.walls.count; i++) add(tier.id, H.x - 14 + 2 * (i % 14), H.z + 12 + 2 * Math.floor(i / 14));
    }
    for (let i = s.list().length; i < l.needs.survivors; i++) {
      add('bunk');
      sim.commands.push('survivors/debugJoin', { role: 'cook' });
      step();
    }
    for (const c of l.cost) inv.stash!.add(c.item, c.count, inv.rules);
  };
  const wall = (x: number, z: number, rot: 0 | 1, structure = 'wood-wall'): Piece => ({ structure, x, z, rot });
  return { sim, p, clock, base, inv, b, s, lv, T, raised, refused, step, seconds, put, hold, add, meet, wall };
}

describe('base levels (B51): the unlock rules', () => {
  it('home starts at level 1 with the safehouse standing in the yard; its footprint blocks Rook', () => {
    const h = home();
    expect(h.lv.level()).toBe(1);
    expect(h.lv.current().name).toBe('Cabin');
    expect(h.lv.next()!.level).toBe(2);
    const out = { x: 0, z: 0 };
    expect(h.sim.collision.resolve(L.safehouse.x, L.safehouse.z, 0.3, out, true)).toBeTruthy();
    // The door is reachable from the yard, inside the starting walls.
    expect(Math.abs(L.safehouse.door.x - H.x)).toBeLessThan(5);
    expect(Math.abs(L.safehouse.door.z - H.z)).toBeLessThan(4);
    // The door claims E only on its step: a generator two metres into the yard keeps its own prompt.
    expect(h.lv.near(L.safehouse.door.x, L.safehouse.door.z + 0.6)).toBe(true);
    expect(h.lv.near(32, 0.6)).toBe(false);
  });

  it('the levels are in order, each bigger than the last: core, wall cap and build radius grow', () => {
    expect(L.levels.map((l) => l.level)).toEqual([1, 2, 3, 4, 5]);
    expect(L.levels.map((l) => l.walls)).toEqual([36, 42, 48, 52, 60]);
    expect(L.levels.map((l) => l.core)).toEqual([
      [20, 16],
      [24, 18],
      [26, 22],
      [28, 24],
      [32, 28],
    ]);
    for (let i = 1; i < L.levels.length; i++) expect(L.levels[i]!.radius).toBeGreaterThan(L.levels[i - 1]!.radius);
    expect(L.levels[0]!.cost).toEqual([]);
    expect(L.levels.slice(1).every((l) => l.cost.length > 0)).toBe(true);
  });

  it('a level is raised only with every need met and the cost paid (backpack, then stash), one at a time', () => {
    const h = home();
    expect(h.lv.why()).toBe('needs');
    h.hold();
    expect(h.lv.level()).toBe(1);
    expect(h.refused).toContain('needs');
    // Needs met, the cost missing.
    const l2 = h.lv.next()!;
    for (const pc of l2.needs.pieces) for (let i = 0; i < pc.count; i++) h.add(pc.structure);
    expect(h.lv.needs().every((n) => n.met)).toBe(true);
    expect(h.lv.why()).toBe('cost');
    // Half in the backpack, half in the stash.
    for (const c of l2.cost) {
      h.inv.backpack.add(c.item, Math.ceil(c.count / 2), h.inv.rules);
      h.inv.stash!.add(c.item, c.count - Math.ceil(c.count / 2), h.inv.rules);
    }
    expect(h.lv.why()).toBeNull();
    h.hold();
    expect(h.lv.level()).toBe(2);
    expect(h.raised).toEqual([2]);
    for (const c of l2.cost) expect(h.lv.have(c.item)).toBe(0);
    // The next level's needs are its own: level 3 asks Metalworking and a bunk.
    expect(h.lv.why()).toBe('needs');
    expect(h.lv.needs().map((n) => n.kind)).toEqual(['tech', 'piece']);
  });

  it('not at night, and not past the top', () => {
    const h = home();
    h.meet();
    h.clock.jumpTo('night');
    expect(h.lv.why()).toBe('night');
    h.hold();
    expect(h.lv.level()).toBe(1);
    h.clock.jumpTo('day');
    h.hold();
    expect(h.lv.level()).toBe(2);
    for (let i = 2; i < 5; i++) {
      h.sim.commands.push('levels/debugRaise', {});
      h.step();
    }
    expect(h.lv.level()).toBe(5);
    expect(h.lv.next()).toBeNull();
    expect(h.lv.why()).toBe('top');
  });

  it('every level can be reached by its needs alone (tech, pieces, walls, survivors)', () => {
    const h = home();
    for (let target = 2; target <= 5; target++) {
      h.meet();
      expect(h.lv.why(), `level ${target}`).toBeNull();
      h.hold();
      expect(h.lv.level()).toBe(target);
    }
    expect(h.raised).toEqual([2, 3, 4, 5]);
  });

  it('save and load keep the level (and what it changes)', () => {
    const a = home();
    a.sim.commands.push('levels/debugRaise', {});
    a.sim.commands.push('levels/debugRaise', {});
    a.step();
    expect(a.lv.level()).toBe(3);
    const saved = JSON.parse(JSON.stringify(saveParts(a.sim)));
    const b = home();
    loadParts(b.sim, saved);
    expect(b.lv.level()).toBe(3);
    expect(levelOf(b.sim)!.radius()).toBe(L.levels[2]!.radius);
  });
});

describe('base levels (B51): what each level changes', () => {
  it('the build radius and the wall cap follow the level', () => {
    const h = home();
    const r1 = L.levels[0]!.radius;
    // Just past level 1's radius, east along the road: out of the area.
    const far = h.wall(Math.round(H.x + r1 + 1), Math.round(H.z + 2), 1);
    h.inv.stash!.add('planks', 50, h.inv.rules);
    h.inv.stash!.add('nails', 50, h.inv.rules);
    expect(h.b.check(far)).toBe('area');
    h.sim.commands.push('levels/debugRaise', {});
    h.step();
    expect(h.b.check(far)).toBeNull();

    // The cap: fill up to level 2's wall count, then one more is refused.
    const cap = L.levels[1]!.walls;
    const near = () =>
      h.base.walls.box.filter(
        (bx, i) =>
          h.base.walls.exists[i] &&
          Math.hypot(bx.x - H.x, bx.z - H.z) <= L.levels[1]!.radius + 1 &&
          /wall|gate/.test(h.base.walls.structure[i]!),
      ).length;
    for (let i = 0; near() < cap; i++) h.add('wood-wall', H.x - 14 + 2 * (i % 14), H.z + 10 + 2 * Math.floor(i / 14));
    expect(h.b.check(far)).toBe('limit');
    h.sim.commands.push('levels/debugRaise', {});
    h.step();
    expect(h.b.check(far)).toBeNull();
  });

  it('pieces wait for their level: the med station at 2, the bunkhouse and the watchtower at 3', () => {
    const h = home();
    techOf(h.sim, CONTENT).add('workbench-1');
    for (const id of ['med-station', 'bunkhouse', 'watchtower']) {
      const s = CONTENT.structures.get(id);
      for (const c of s.cost) h.inv.stash!.add(c.item, c.count, h.inv.rules);
    }
    const spot = (id: string) => ({ structure: id, x: Math.round(H.x - 2), z: Math.round(H.z + 8), rot: 0 as const });
    expect(h.b.check(spot('med-station'))).toBe('level');
    h.sim.commands.push('levels/debugRaise', {});
    h.step();
    expect(h.b.check(spot('med-station'))).not.toBe('level');
    expect(h.b.check(spot('bunkhouse'))).toBe('level');
    h.sim.commands.push('levels/debugRaise', {});
    h.step();
    expect(h.b.check(spot('bunkhouse'))).not.toBe('level');
    expect(h.b.check(spot('watchtower'))).not.toBe('level');
  });

  it('one watchtower until level 5, then two', () => {
    const h = home();
    techOf(h.sim, CONTENT).add('workbench-1');
    for (let i = 0; i < 2; i++) {
      h.sim.commands.push('levels/debugRaise', {});
      h.step();
    }
    for (const c of CONTENT.structures.get('watchtower').cost) h.inv.stash!.add(c.item, c.count * 3, h.inv.rules);
    h.add('watchtower', H.x - 6, H.z + 10);
    const second = { structure: 'watchtower', x: Math.round(H.x + 4), z: Math.round(H.z + 10), rot: 0 as const };
    expect(h.b.check(second)).toBe('limit');
    for (let i = 0; i < 2; i++) {
      h.sim.commands.push('levels/debugRaise', {});
      h.step();
    }
    expect(h.b.check(second)).toBeNull();
  });

  it('beds: a bunk holds one, a bunkhouse two, and level 5’s second floor one more', () => {
    const h = home();
    expect(h.s.beds()).toBe(0);
    h.add('bunk');
    expect(h.s.beds()).toBe(1);
    h.add('bunkhouse');
    expect(h.s.beds()).toBe(3);
    for (let i = 0; i < 4; i++) {
      h.sim.commands.push('levels/debugRaise', {});
      h.step();
    }
    expect(h.s.beds()).toBe(4); // 1 + 2 + 1, at the cap of 4
  });

  it('the roof mast (level 5) opens one more radio channel: one more message each morning', () => {
    const h = home();
    expect(levelOf(h.sim)!.channels()).toBe(0);
    for (let i = 0; i < 4; i++) {
      h.sim.commands.push('levels/debugRaise', {});
      h.step();
    }
    expect(levelOf(h.sim)!.channels()).toBe(1);
    const R = CONTENT.balance.radio;
    const points = BASE.spawnPoints.map((p) => p.id);
    let more = 0;
    for (let day = 2; day < 12; day++) {
      const a = rollMorning(R, { seed: 'mast', day, bigNight: false, points }).length;
      const b = rollMorning(R, { seed: 'mast', day, bigNight: false, points, channels: 1 }).length;
      more += b - a;
    }
    expect(more).toBeGreaterThan(0);
  });

  it('the med station heals Rook beside it and mends injured survivors faster', () => {
    const h = home();
    const combat = getCombat(h.sim, CONTENT);
    const e = h.p.eid;
    combat.Health.hp[e] = combat.Health.max[e]! - 30;
    const station = { x: H.x - 4, z: H.z + 8 };
    h.add('med-station', station.x, station.z);
    expect(levelOf(h.sim)!.mend()).toBe(L.med.mend);
    h.put(station.x + 5, station.z + 5);
    const far = combat.Health.hp[e]!;
    h.seconds(2);
    expect(combat.Health.hp[e]).toBeCloseTo(far, 0);
    h.put(station.x, station.z + 1.5);
    const before = combat.Health.hp[e]!;
    h.seconds(5);
    expect(combat.Health.hp[e]! - before).toBeGreaterThan(L.med.heal * 4);
  });

  it('decor cheers survivors up: a bonus to their work per piece (capped), happy with enough of it', () => {
    const h = home();
    expect(levelOf(h.sim)!.morale()).toEqual({ bonus: 0, happy: false });
    const decor = CONTENT.structures.all.filter((s) => s.tab === 'decor');
    expect(decor.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < L.decor.happy; i++) h.add(decor[i]!.id);
    expect(levelOf(h.sim)!.morale().happy).toBe(true);
    for (let i = L.decor.happy; i < decor.length; i++) h.add(decor[i]!.id);
    expect(levelOf(h.sim)!.morale().bonus).toBeCloseTo(L.decor.per * L.decor.max);
    h.add('bunk');
    h.sim.commands.push('survivors/debugJoin', { role: 'cook' });
    h.step();
    h.inv.stash!.add('canned-food', 4, h.inv.rules);
    const view = h.s.list()[0]!;
    expect(view.mood === 'happy' || view.mood === 'steady').toBe(true);
  });

  it('a watchtower calls out zombies near it at night, by the side of home they’re on; its guard sees farther', () => {
    const h = home();
    const warn: { count: number; dir: string }[] = [];
    h.sim.events.on('levels/warning', (e) => warn.push(e));
    expect(levelOf(h.sim)!.guardReach()).toBe(1);
    h.add('watchtower', H.x - 4, H.z + 10);
    expect(levelOf(h.sim)!.guardReach()).toBe(L.watch.guard);
    const z = getZombies(h.sim, CONTENT);
    z.spawn('walker', H.x - 4, H.z + 10 + L.watch.range - 5, 1);
    h.seconds(1);
    expect(warn).toEqual([]); // by day, nothing
    h.clock.jumpTo('night');
    h.seconds(1);
    expect(warn.length).toBe(1);
    expect(warn[0]!.dir).toBe('south');
    h.seconds(2);
    expect(warn.length).toBe(1); // at most every `every` seconds
  });

  it('sides of home in words', () => {
    expect(sideOf({ x: 0, z: 0 }, 10, 0)).toBe('east');
    expect(sideOf({ x: 0, z: 0 }, 0, -10)).toBe('north');
    expect(sideOf({ x: 0, z: 0 }, -10, 10)).toBe('south-west');
  });
});
