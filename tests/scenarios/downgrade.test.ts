import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { capture, check, restore, type SaveFile } from '../../src/save';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import { registerCrafting } from '../../src/sim/crafting';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { registerScavenge } from '../../src/sim/scavenge';
import { Simulation } from '../../src/sim/simulation';
import { siteSlots } from '../../src/world';
import { registerStealth } from '../../src/sim/stealth';
import { registerSurvival } from '../../src/sim/survival';
import { registerClock } from '../../src/sim/time';

/**
 * Rollback safety (B62, docs/adr/0067): a save written by a newer build, with things this build has
 * never heard of, loads here and saves back without losing any of them. A batch can then be rolled
 * back after players built, crafted or learned what it added, and rolled forward again, with every
 * save whole. See the roadmap's "Regression, compatibility and rollback" rules.
 */
const NIGHT = 'first-night';

function game() {
  const sim = new Simulation(7);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  registerNight(sim, CONTENT, NIGHT);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  registerScavenge(sim, CONTENT, p, inv);
  registerStealth(sim, CONTENT, p, inv);
  registerSurvival(sim, CONTENT, p, inv);
  const build = registerBuilding(sim, CONTENT, base, inv);
  const craft = registerCrafting(sim, CONTENT, inv, base);
  const prog = registerProgression(sim, CONTENT, p, inv);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  return { sim, p, clock, base, inv, build, craft, prog, step, world: { night: NIGHT, seed: 7, day: 1 } };
}
type Game = ReturnType<typeof game>;

/** The first free cell near home for a piece. */
function spot(g: Game, structure: string) {
  for (let r = 2; r < 10; r++)
    for (let dx = -r; dx <= r; dx++)
      for (const dz of [-r, r]) {
        const piece = { structure, x: 30 + dx, z: dz, rot: 0 as const };
        if (g.build.check(piece) === null) return piece;
      }
  throw new Error(`no room for ${structure}`);
}

const plain = (f: SaveFile) => JSON.parse(JSON.stringify({ ...f, savedAt: '' })) as SaveFile;
type Wall = { x: number; z: number; rot: 0 | 1; structure: string; hp: number; max: number; active: boolean; exists: boolean };

/** A save as this build writes it, with two pieces built at the end (a sawhorse and a wall). */
function saveWithPieces(): SaveFile {
  const g = game();
  g.inv.stash!.add('logs', 20, g.inv.rules);
  g.inv.stash!.add('stone', 20, g.inv.rules);
  g.inv.stash!.add('planks', 20, g.inv.rules);
  g.inv.stash!.add('nails', 40, g.inv.rules);
  g.sim.commands.push('build/place', spot(g, 'sawhorse'));
  g.step();
  g.sim.commands.push('build/place', spot(g, 'wood-wall'));
  g.step();
  return plain(capture(g.sim, g.world));
}

/**
 * The same save as a newer build might write it: a piece this build doesn't know in the middle of
 * the base, a newer tier over one of the starting walls, items, tech, a perk and a blueprint it
 * doesn't know, and a whole slice for a system it doesn't have.
 */
function fromNewerBuild(file: SaveFile): SaveFile {
  const game = structuredClone(file.game) as Record<string, unknown>;
  const base = game.base as Wall[];
  const own = CONTENT.bases.get('pinewood-home').walls.length;
  const well: Wall = { x: 36, z: 6, rot: 0, structure: 'future-well', hp: 300, max: 300, active: true, exists: true };
  base.splice(own, 0, well); // before the sawhorse and the wall built here
  base[0] = { ...base[0]!, structure: 'future-razor-wall', hp: 410, max: 410 };
  const inv = game.inventory as { backpack: unknown[]; quickbar: (string | null)[] };
  inv.backpack[inv.backpack.length - 1] = { item: 'future-saddle', count: 1, durability: 77 };
  inv.quickbar[4] = 'future-saddle';
  const craft = game.crafting as { tech: string[]; blueprints: string[] };
  craft.tech.push('future-horsemanship');
  craft.blueprints.push('future-blueprint');
  (game.progression as { perks: string[] }).perks.push('future-perk');
  // A loot site this build left fresh, now holding a newer item (and one it knows).
  const { tile, i } = siteSlots(CONTENT)[0]!;
  const scav = game.scavenge as Record<string, unknown[]>;
  (scav[tile] ??= []).push({
    i,
    state: 'ready',
    opened: true,
    contents: [
      { item: 'planks', count: 2 },
      { item: 'future-saddle', count: 1 },
    ],
    uses: 1,
    readyAt: 0,
  });
  game.horses = { herds: [{ id: 'h1', x: 120, z: -40, trust: 35 }], version: 1 };
  return { ...file, game };
}

describe('rollback safety (B62): a newer build’s save in this build', () => {
  const newer = fromNewerBuild(saveWithPieces());

  it('passes the checks: unknown things are no reason to refuse a save', () => {
    const g = game();
    const r = check(g.sim, newer, g.world);
    expect('file' in r ? 'ok' : r.error).toBe('ok');
  });

  it('keeps every piece after an unknown one, and plays without it', () => {
    const g = game();
    restore(g.sim, newer);
    const own = CONTENT.bases.get('pinewood-home').walls.length;
    const W = g.base.walls;
    // The placeholder holds the unknown piece's id: nothing stands there, nothing collides, nothing defends it.
    expect(W.exists[own]).toBe(0);
    expect(W.solid[own]).toBe(0);
    expect(g.base.wallAt(36, 6, 0.5)).toBe(-1);
    // Everything built after it is still there, at its own id.
    expect(W.structure[own + 1]).toBe('sawhorse');
    expect(W.structure[own + 2]).toBe('wood-wall');
    expect(g.base.standingOf('sawhorse')).toBe(1);
    // A newer tier over a starting wall: this build keeps its own wall standing there (no hole in the fence).
    expect(W.exists[0]).toBe(1);
    expect(W.active[0]).toBe(1);
    expect(CONTENT.structures.has(W.structure[0]!)).toBe(true);
    // The base still works: a rating, a weakest wall, building more.
    expect(g.base.rating()).toBeGreaterThan(0);
    expect(g.base.weakest()).toBeGreaterThanOrEqual(0);
    g.inv.stash!.add('logs', 10, g.inv.rules);
    g.inv.stash!.add('nails', 10, g.inv.rules);
    g.sim.commands.push('build/place', spot(g, 'wood-wall'));
    g.step();
    expect(W.structure[W.structure.length - 1]).toBe('wood-wall');
    expect(W.structure.length).toBe(newer.game.base instanceof Array ? (newer.game.base as Wall[]).length + 1 : -1);
  });

  it('saves everything back as it came, so the newer build gets it all again', () => {
    const g = game();
    restore(g.sim, newer);
    g.step(5);
    const back = plain(capture(g.sim, g.world)).game as Record<string, unknown>;
    const want = newer.game as Record<string, unknown>;
    expect(back.base).toEqual(want.base);
    expect(back.horses).toEqual(want.horses);
    expect((back.crafting as { tech: string[] }).tech).toEqual((want.crafting as { tech: string[] }).tech);
    expect((back.crafting as { blueprints: string[] }).blueprints).toEqual((want.crafting as { blueprints: string[] }).blueprints);
    expect((back.progression as { perks: string[] }).perks).toEqual((want.progression as { perks: string[] }).perks);
    expect(back.inventory).toEqual(want.inventory);
    expect(back.scavenge).toEqual(want.scavenge);
  });

  it('and a save made after more play still carries them (two round trips)', () => {
    const g = game();
    restore(g.sim, newer);
    g.step(30);
    const once = plain(capture(g.sim, g.world));
    const h = game();
    restore(h.sim, once);
    const twice = plain(capture(h.sim, h.world)).game as Record<string, unknown>;
    expect(twice.base).toEqual(newer.game.base);
    expect(twice.horses).toEqual(newer.game.horses);
  });
});
