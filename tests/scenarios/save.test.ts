import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { capture, check, memoryBackend, restore, SAVE_VERSION, SaveStore, type SaveFile } from '../../src/save';
import { decode, encode } from '../../src/save/codec';
import { migrate, scavengeToTiles, type Migration } from '../../src/save/migrations';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import { registerCrafting } from '../../src/sim/crafting';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { registerScavenge } from '../../src/sim/scavenge';
import { Simulation } from '../../src/sim/simulation';
import { registerStealth } from '../../src/sim/stealth';
import { registerSurvival } from '../../src/sim/survival';
import { registerClock } from '../../src/sim/time';

const NIGHT = 'first-night';
const SEED = 7;
const FIXTURES = join(import.meta.dirname, '../fixtures/saves');
const fixture = (version: number) => join(FIXTURES, `save-v${version}.json`);

/** The whole game's sim, registered in the game's order (as the features do). */
function game(seed = SEED) {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  const clock = registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, 'pinewood-home', p);
  const night = registerNight(sim, CONTENT, NIGHT);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const scavenge = registerScavenge(sim, CONTENT, p, inv);
  const stealth = registerStealth(sim, CONTENT, p, inv);
  const survival = registerSurvival(sim, CONTENT, p, inv);
  const build = registerBuilding(sim, CONTENT, base, inv);
  const craft = registerCrafting(sim, CONTENT, inv, base);
  const prog = registerProgression(sim, CONTENT, p, inv);
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
      sim.step();
    }
  };
  const world = { night: NIGHT, seed, day: clock.day() };
  return { sim, p, clock, base, night, inv, scavenge, stealth, survival, build, craft, prog, step, world };
}

/** The first free grid cell near home for a piece (the building rules decide). */
function spot(g: ReturnType<typeof game>, structure: string) {
  for (let r = 2; r < 10; r++)
    for (let dx = -r; dx <= r; dx++)
      for (const dz of [-r, r]) {
        const piece = { structure, x: 30 + dx, z: dz, rot: 0 as const };
        if (g.build.check(piece) === null) return piece;
      }
  throw new Error(`no room for ${structure}`);
}

/** A game two days in: walls built and demolished, a sawhorse at work, perks, blueprints, a looted site, hungry Rook, at dusk. */
function played() {
  const g = game();
  const { sim, inv, step, clock, base, prog, survival } = g;
  inv.stash!.add('logs', 6, inv.rules);
  inv.stash!.add('stone', 20, inv.rules);
  inv.give('blueprint-batteries', 1);
  sim.commands.push('progress/debugXp', { amount: 400 });
  step();
  // Loot the shop (the home tile's first site: a tile delta, B22).
  const { Transform: T } = sim.c;
  T.x[g.p.eid] = T.px[g.p.eid] = 25;
  T.z[g.p.eid] = T.pz[g.p.eid] = -4.8;
  const input = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: true };
  for (let t = 0; t < 400 && g.scavenge.sites[13]?.state === 'ready'; t++) {
    sim.commands.push('player/input', input);
    sim.step();
  }
  expect(g.scavenge.sites[13]?.state).not.toBe('ready');
  prog.take('quiet-hands');
  prog.take('deep-pockets');
  sim.commands.push('build/place', spot(g, 'sawhorse'));
  step();
  sim.commands.push('build/place', spot(g, 'wood-wall'));
  step();
  expect(base.standingOf('sawhorse')).toBe(1);
  sim.commands.push('build/upgrade', { wall: base.count() - 1 });
  sim.commands.push('build/demolish', { wall: 0 });
  sim.commands.push('craft/queue', { recipe: 'planks' });
  sim.commands.push('craft/queue', { recipe: 'planks' });
  step(40);
  survival.set('food', 31);
  T.x[g.p.eid] = T.px[g.p.eid] = 33;
  clock.jumpTo('dawn', 1);
  clock.jumpTo('day', 3); // day 2
  clock.jumpTo('dusk', 50); // tonight is planned
  step();
  return g;
}

/** A save as it round-trips through storage (JSON), without the time it was written. */
const plain = (f: SaveFile) => JSON.parse(JSON.stringify({ ...f, savedAt: '' })) as SaveFile;

describe('saves (B21): round trip', () => {
  it('a played game saves, loads into a fresh one, and saves again identically', () => {
    const a = played();
    const file = plain(capture(a.sim, { ...a.world, day: a.clock.day() }));
    expect(file.version).toBe(SAVE_VERSION);
    expect(Object.keys(file.game).sort()).toEqual(
      ['base', 'clock', 'crafting', 'inventory', 'night', 'player', 'progression', 'scavenge', 'stealth', 'survival'].sort(),
    );
    const b = game();
    const r = check(b.sim, file, b.world);
    expect('file' in r ? 'ok' : r.error).toBe('ok');
    restore(b.sim, file);
    expect(plain(capture(b.sim, { ...b.world, day: b.clock.day() }))).toEqual(file);
    // And what it means in play:
    expect(b.clock.day()).toBe(2);
    expect(b.clock.phase()).toBe('dusk');
    expect(b.base.count()).toBe(a.base.count());
    expect(b.base.standingOf('sawhorse')).toBe(1);
    expect(b.inv.backpack.size).toBe(CONTENT.balance.inventory.backpackSlots + 2); // Deep pockets
    expect(b.prog.level()).toBe(a.prog.level());
    expect(b.prog.has('deep-pockets')).toBe(true);
    expect(b.craft.check('batteries')).not.toBe('blueprint');
    expect(b.craft.queue('sawhorse').length).toBe(a.craft.queue('sawhorse').length);
    expect(b.survival.need('food')).toBe(a.survival.need('food'));
    expect(b.night.plan()).toEqual(a.night.plan()); // tonight's forecast is kept
    expect(b.sim.tick).toBe(a.sim.tick);
    expect(b.sim.rng.next()).toBe(a.sim.rng.next());
  }, 30_000);

  it('a save from another world (night setup) is refused; another seed is fine (the save holds the random state)', () => {
    const a = played();
    const file = plain(capture(a.sim, a.world));
    const other = game(99);
    expect(check(other.sim, { ...file, night: 'elsewhere' }, other.world)).toEqual({ error: 'a save from another world' });
    expect('file' in check(other.sim, file, other.world)).toBe(true);
  }, 30_000);
});

describe('saves (audit): an imported file is untrusted', () => {
  it('refuses a file, or a gzip that unpacks, past the size cap, before it can exhaust memory', async () => {
    // 1 MiB of spaces gzips to ~1 kB: the shape of a "zip bomb", scaled down with a small cap.
    const big = await encode({ pad: ' '.repeat(1024 * 1024) });
    expect(big.byteLength).toBeLessThan(8 * 1024);
    await expect(decode(big, 64 * 1024)).rejects.toThrow('too big');
    await expect(decode(new Uint8Array(70 * 1024), 64 * 1024)).rejects.toThrow('too big');
    expect(await decode(big)).toMatchObject({ pad: expect.any(String) }); // the real cap is far above any save
  });
});

describe('saves (B21): storage', () => {
  it('gzip round trip; the store keeps the last save as a backup; damage falls back to it', async () => {
    const a = played();
    const one = plain(capture(a.sim, a.world));
    const bytes = await encode(one);
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]); // gzip
    expect(await decode(bytes)).toEqual(one);
    const backend = memoryBackend();
    const store = new SaveStore(backend);
    const fresh = game();
    expect(await store.load(fresh.sim, fresh.world)).toEqual({ from: null, file: null, problem: null });
    await store.write(one);
    a.step(20);
    const two = plain(capture(a.sim, a.world));
    await store.write(two);
    expect((await store.load(game().sim, fresh.world)).file?.tick).toBe(two.tick);
    // Corrupt the main save: the backup (the previous save) loads, and says why.
    const main = backend.slots.get('main')!;
    backend.slots.set('main', main.slice(0, main.length / 2));
    const fallback = await store.load(game().sim, fresh.world);
    expect(fallback.from).toBe('backup');
    expect(fallback.file?.tick).toBe(one.tick);
    expect(fallback.problem).toBe('the main save is damaged');
    // A main save that reads but fails its checks (a broken slice) also falls back.
    backend.slots.set('main', await encode({ ...two, game: { ...two.game, base: [{ nonsense: true }] } }));
    const checked = await store.load(game().sim, fresh.world);
    expect(checked.from).toBe('backup');
    expect(checked.problem).toMatch(/^the main save: bad save: base/);
    // The next write after loading the backup keeps that good backup (the bad main isn't kept).
    const healed = new SaveStore(backend);
    await healed.load(game().sim, fresh.world);
    await healed.write(two);
    expect((await decode(backend.slots.get('backup')!)) as SaveFile).toMatchObject({ tick: one.tick });
    // Both gone bad: nothing loads, and the game starts fresh.
    backend.slots.set('main', new Uint8Array([4, 5, 6]));
    backend.slots.set('backup', new Uint8Array([1, 2, 3]));
    expect((await store.load(game().sim, fresh.world)).from).toBeNull();
  }, 60_000);
});

describe('saves (B21): migrations', () => {
  it('runs each step in order up to the current version; refuses future versions and gaps', () => {
    const steps: Migration[] = [
      { from: 1, migrate: (s) => ({ ...s, a: 1 }) },
      { from: 2, migrate: (s) => ({ ...s, b: (s.a as number) + 1 }) },
    ];
    expect(migrate({ version: 1 }, steps, 3)).toEqual({ version: 3, a: 1, b: 2 });
    expect(migrate({ version: 2, a: 5 }, steps, 3)).toEqual({ version: 3, a: 5, b: 6 });
    expect(() => migrate({ version: 4 }, steps, 3)).toThrow(/newer than this game/);
    expect(() => migrate({ version: 1 }, [steps[1]!], 3)).toThrow(/no migration from save version 1/);
    expect(() => migrate('junk', steps, 3)).toThrow(/not a save/);
  });
});

describe('saves (B21): fixtures', () => {
  // A fixture of each released save format. Every later version must keep loading them all (through
  // migrations). Today's is written when it's missing: UPDATE_SAVE_FIXTURE=1 rewrites it.
  const current = fixture(SAVE_VERSION);
  if (process.env.UPDATE_SAVE_FIXTURE || !existsSync(current)) {
    const a = played();
    writeFileSync(
      current,
      `${JSON.stringify({ ...plain(capture(a.sim, { ...a.world, day: a.clock.day() })), savedAt: '2026-11-09T12:00:00.000Z' }, null, 1)}\n`,
    );
  }
  for (let version = 1; version <= SAVE_VERSION; version++)
    it(`the version ${version} fixture loads into today’s game`, () => {
      const raw = JSON.parse(readFileSync(fixture(version), 'utf8')) as SaveFile;
      expect(raw.version).toBe(version);
      expect(raw.day).toBe(2);
      const g = game();
      const r = check(g.sim, raw, g.world);
      if (!('file' in r)) throw new Error(r.error);
      restore(g.sim, r.file);
      expect(g.clock.day()).toBe(2);
      expect(g.prog.has('quiet-hands')).toBe(true);
      expect(g.base.standingOf('sawhorse')).toBe(1);
      if (version >= 2) expect(g.scavenge.sites[13]?.state).not.toBe('ready'); // the shop, looted on day 1
      g.step(20); // and it plays on
      expect(g.clock.phase()).toBe('dusk');
    }, 30_000);
});

describe('saves (B22): tile deltas', () => {
  it('save only the sites that changed, by tile, and load them back', () => {
    const a = played();
    const slice = plain(capture(a.sim, { ...a.world, day: 2 })).game.scavenge as Record<string, { i: number; state: string }[]>;
    expect(Object.keys(slice)).toEqual(['street-east']); // the shop is the home tile's first site
    expect(slice['street-east']).toMatchObject([{ i: 0, opened: true }]);
    const b = game();
    restore(b.sim, capture(a.sim, { ...a.world, day: 2 }));
    expect(b.scavenge.sites.map((s) => s.state)).toEqual(a.scavenge.sites.map((s) => s.state));
  }, 30_000);

  it('v1 → v2: the street’s one list becomes deltas by tile (unchanged sites dropped)', () => {
    const fresh = (uses = 1) => ({ state: 'ready', opened: false, contents: [], uses, readyAt: 0 });
    const list = CONTENT.sites
      .get('pinewood-street')
      .lootables.slice(0, 33)
      .map((l) => fresh(CONTENT.lootables.get(l.kind).uses ?? 1));
    list[0] = { ...fresh(), state: 'open', opened: true, contents: [{ item: 'cloth', count: 2 }] as never[] }; // a car trunk on the street
    list[13] = { ...fresh(), state: 'spent', opened: true, readyAt: 900 }; // the shop
    const out = scavengeToTiles({ version: 1, game: { scavenge: list } });
    expect(out.game).toEqual({
      scavenge: {
        street: [{ i: 0, state: 'open', opened: true, contents: [{ item: 'cloth', count: 2 }], uses: 1, readyAt: 0 }],
        'street-east': [{ i: 0, state: 'spent', opened: true, contents: [], uses: 1, readyAt: 900 }],
      },
    });
  });
});
