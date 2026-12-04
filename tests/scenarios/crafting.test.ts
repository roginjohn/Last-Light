import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { techCycle } from '../../src/content/validateCrafting';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerBase } from '../../src/sim/base';
import { registerBuilding, type Piece } from '../../src/sim/base/build';
import { registerCrafting } from '../../src/sim/crafting';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';

type Cmd = 'craft/hold' | 'craft/queue' | 'craft/cancel' | 'craft/learn' | 'build/place';

/** The real street and base, Rook at home (morning). `stock` goes into the stash. */
function scene(stock: [string, number][] = []) {
  const sim = new Simulation(5);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  for (const [item, n] of stock) inv.stash!.add(item, n, inv.rules);
  const b = registerBuilding(sim, CONTENT, base, inv);
  const craft = registerCrafting(sim, CONTENT, inv, base);
  const refused: string[] = [];
  const done: string[] = [];
  sim.events.on('craft/refused', (e) => refused.push(e.reason));
  sim.events.on('build/refused', (e) => refused.push(e.reason));
  sim.events.on('craft/done', (e) => done.push(`${e.count} ${e.item} → ${e.where}`));
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.ceil(s / SIM_STEP));
  const cmd = <K extends Cmd>(type: K, payload: Parameters<typeof sim.commands.push<K>>[1]) => {
    sim.commands.push(type, payload);
    step();
  };
  const total = (item: string) => inv.backpack.count(item) + (inv.stash?.count(item) ?? 0);
  /** A free spot for a station near home: the first grid cell the building rules accept. */
  const spot = (structure: string): Piece => {
    for (let r = 2; r < 10; r++)
      for (let dx = -r; dx <= r; dx++)
        for (const dz of [-r, r]) {
          const piece: Piece = { structure, x: 30 + dx, z: dz, rot: 0 };
          if (b.check(piece) === null) return piece;
        }
    throw new Error(`no room for ${structure}`);
  };
  const away = () => {
    const { Transform: T } = sim.c;
    T.x[p.eid] = T.px[p.eid] = 120; // far down the street
    T.z[p.eid] = T.pz[p.eid] = 0;
  };
  /** Empties every slot (the "no room" cases fill them afterwards). */
  const clear = () => {
    inv.backpack.slots.fill(null);
    inv.stash!.slots.fill(null);
  };
  return { sim, p, base, inv, b, craft, refused, done, step, seconds, cmd, total, spot, away, clear };
}

describe('crafting (B18): content', () => {
  it('the tech tree is acyclic, and the check finds a cycle when there is one', () => {
    expect(techCycle(CONTENT.tech.all)).toEqual([]);
    expect(
      techCycle([
        { id: 'a', requires: [] },
        { id: 'b', requires: ['a', 'd'] },
        { id: 'c', requires: ['b'] },
        { id: 'd', requires: ['c'] },
      ]),
    ).toEqual(['b', 'd', 'c']);
    // Every recipe's station is a station structure (or "hand"), and every station has a recipe, but for
    // somewhere to sleep or keep watch: the survivors' bunk (B40), the bunkhouse and the watchtower (B51).
    const stations = CONTENT.structures.all.filter((s) => s.kind === 'station').map((s) => s.id);
    const L = CONTENT.balance.levels;
    const noRecipe = new Set([CONTENT.balance.survivors?.bed, ...Object.keys(L?.beds ?? {}), L?.watch.structure]);
    for (const r of CONTENT.recipes.all) expect(['hand', ...stations]).toContain(r.station);
    for (const s of stations.filter((x) => !noRecipe.has(x)))
      expect(CONTENT.recipes.all.some((r) => r.station === s)).toBe(true);
  });
});

describe('crafting (B18): by hand', () => {
  it('holding crafts after the recipe’s time; letting go pauses, holding again resumes', () => {
    const { craft, cmd, seconds, total, done } = scene();
    const cloth = total('cloth'),
      bandages = total('bandage');
    const time = CONTENT.recipes.get('bandage').time;
    cmd('craft/hold', { recipe: 'bandage' });
    seconds(time / 2);
    cmd('craft/hold', { recipe: null });
    const half = craft.hand()?.progress ?? 0;
    expect(half).toBeGreaterThan(time / 3);
    seconds(2); // let go: nothing moves
    expect(craft.hand()?.progress).toBe(half);
    expect(total('bandage')).toBe(bandages);
    cmd('craft/hold', { recipe: 'bandage' });
    seconds(time / 2 + 0.2);
    expect(total('bandage')).toBe(bandages + 1);
    expect(total('cloth')).toBe(cloth - 2);
    expect(done).toEqual(['1 bandage → backpack']);
    expect(craft.hand()).toBeNull(); // one craft per hold
  });

  it('is atomic: with no room for the result nothing is taken (the "no room" case)', () => {
    const { inv, craft, cmd, seconds, total, refused, clear, away } = scene();
    clear();
    away(); // no stash out here
    inv.backpack.add('logs', 1, inv.rules);
    for (let i = 1; i < inv.backpack.size; i++) inv.backpack.slots[i] = { item: 'canned-food', count: 10, durability: 0 }; // every slot full, logs stacked alone
    // One log → one plank: the log's slot frees up, so it fits.
    expect(craft.check('hand-planks')).toBeNull();
    // Make the log stack 2: now the slot stays and there's no room for planks.
    inv.backpack.add('logs', 1, inv.rules);
    expect(craft.check('hand-planks')).toBe('room');
    cmd('craft/hold', { recipe: 'hand-planks' });
    seconds(1);
    expect(refused).toContain('room');
    expect(total('logs')).toBe(2);
    expect(total('planks')).toBe(0);
  });

  it('needs the materials (from the backpack, and the stash only at home)', () => {
    const { inv, craft, away, clear } = scene();
    clear();
    inv.stash!.add('cloth', 2, inv.rules);
    expect(craft.check('bandage')).toBeNull(); // at home: the stash counts
    away();
    expect(craft.check('bandage')).toBe('materials');
  });
});

describe('crafting (B18): tech and stations', () => {
  it('a station needs its tech to be built; learning needs the parents and pays the cost', () => {
    const { b, cmd, craft, total, refused } = scene([
      ['planks', 30],
      ['nails', 60],
      ['wire', 2],
      ['scrap-metal', 20],
      ['machine-parts', 1],
    ]);
    const bench: Piece = { structure: 'workbench-1', x: 26, z: 4, rot: 0 };
    expect(b.check(bench)).toBe('tech');
    expect(craft.checkLearn('metalworking')).toBe('parents');
    const planks = total('planks');
    cmd('craft/learn', { tech: 'workbench-1' });
    expect(craft.knows('workbench-1')).toBe(true);
    expect(total('planks')).toBe(planks - 6);
    expect(craft.checkLearn('workbench-1')).toBe('known');
    expect(craft.checkLearn('metalworking')).toBeNull();
    expect(refused).toEqual([]);
  });

  it('station recipes need a standing station and Rook at home', () => {
    const { craft, cmd, spot, away, step } = scene([
      ['planks', 10],
      ['nails', 20],
      ['logs', 4],
    ]);
    expect(craft.check('planks')).toBe('station');
    cmd('build/place', spot('sawhorse'));
    step();
    expect(craft.check('planks')).toBeNull();
    away();
    expect(craft.check('planks')).toBe('home');
  });

  it('queued jobs take their inputs at once and finish while Rook is away; a cancelled job gives them back', () => {
    const { craft, cmd, spot, away, seconds, total, done, base } = scene([
      ['planks', 10],
      ['nails', 20],
      ['logs', 3],
    ]);
    cmd('build/place', spot('sawhorse'));
    expect(base.standingOf('sawhorse')).toBe(1);
    const planks = total('planks');
    cmd('craft/queue', { recipe: 'planks' });
    cmd('craft/queue', { recipe: 'planks' });
    cmd('craft/queue', { recipe: 'planks' });
    expect(total('logs')).toBe(0);
    expect(craft.queue('sawhorse')).toHaveLength(3);
    cmd('craft/cancel', { station: 'sawhorse', index: 2 });
    expect(total('logs')).toBe(1);
    away();
    seconds(CONTENT.recipes.get('planks').time * 2 + 0.5); // one sawhorse: one job at a time
    expect(craft.queue('sawhorse')).toHaveLength(0);
    expect(total('planks')).toBe(planks + 6);
    expect(done).toEqual(['3 planks → stash', '3 planks → stash']);
  });

  it('a finished job waits for room in the stash, then lands', () => {
    const { inv, craft, cmd, spot, seconds, total } = scene([
      ['planks', 10],
      ['nails', 20],
      ['logs', 1],
    ]);
    cmd('build/place', spot('sawhorse'));
    cmd('craft/queue', { recipe: 'planks' });
    // Fill every free stash slot (and top up the planks stack) after queueing.
    const stash = inv.stash!;
    const stack = CONTENT.items.get('planks').stack;
    stash.slots.forEach(
      (s, i) => (stash.slots[i] = s ? { ...s, count: s.item === 'planks' ? stack : s.count } : { item: 'stone', count: 30, durability: 0 }),
    );
    const planks = total('planks');
    seconds(CONTENT.recipes.get('planks').time + 1);
    expect(craft.queue('sawhorse')[0]?.blocked).toBe(true);
    expect(total('planks')).toBe(planks);
    stash.slots[stash.size - 1] = null;
    seconds(0.2);
    expect(craft.queue('sawhorse')).toHaveLength(0);
    expect(total('planks')).toBe(planks + 3);
  });

  it('loot → craft → build: logs from a tree become planks at the sawhorse, and the planks become a wall', () => {
    const { inv, b, cmd, spot, seconds, total, base } = scene();
    // Start from nothing but the sawhorse's materials and a few logs (as if chopped from a tree).
    inv.backpack.slots.fill(null);
    inv.stash!.slots.fill(null);
    inv.stash!.add('planks', 4, inv.rules);
    inv.stash!.add('nails', 12, inv.rules);
    inv.give('logs', 2);
    cmd('build/place', spot('sawhorse'));
    expect(total('planks')).toBe(0);
    cmd('craft/queue', { recipe: 'planks' });
    cmd('craft/queue', { recipe: 'planks' });
    seconds(CONTENT.recipes.get('planks').time * 2 + 0.5);
    expect(total('planks')).toBe(6);
    const before = base.count();
    const wall = spot('wood-wall');
    expect(b.check(wall)).toBeNull();
    cmd('build/place', wall);
    expect(base.count()).toBe(before + 1);
    expect(total('planks')).toBe(2);
  });

  it('stations are not defenses: they don’t change the rating, the weakest wall or the wall count', () => {
    const { base, cmd, spot } = scene([
      ['planks', 10],
      ['nails', 20],
    ]);
    const rating = base.rating(),
      weakest = base.weakest(),
      walls = base.count(),
      standing = base.standing();
    cmd('build/place', spot('sawhorse'));
    expect(base.standingOf('sawhorse')).toBe(1);
    expect(base.rating()).toBe(rating);
    expect(base.weakest()).toBe(weakest);
    expect(base.count()).toBe(walls); // the night card's "Walls n/m" counts walls and gates only
    expect(base.standing()).toBe(standing);
  });
});
