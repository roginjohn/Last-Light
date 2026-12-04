import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT, loadMaps, overlaid } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { tileColliders } from '../../src/render/world/tileBuilder';
import { readAccount } from '../../src/save/account';
import { challengeBoard, recordChallenge } from '../../src/save/challenges';
import { registerBase } from '../../src/sim/base';
import { registerBuilding } from '../../src/sim/base/build';
import type { BoxCollider } from '../../src/sim/collision';
import { registerInventory } from '../../src/sim/inventory';
import { dayKey, pickChallenges, weekKey } from '../../src/sim/journal/challenges';
import { registerJournal } from '../../src/sim/journal';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { registerScavenge } from '../../src/sim/scavenge';
import { Simulation } from '../../src/sim/simulation';
import { registerClock } from '../../src/sim/time';
import { World, worldSites, type Tile } from '../../src/world';
import { WorldMap } from '../../src/world/map';
import { validateWorld } from '../../src/world/validate';

const J = CONTENT.balance.journal!;
const BASE = CONTENT.bases.get('pinewood-home');
const H = BASE.home;

/** Kit of every world site (by index, the scavenge order). */
function kitsOf(content: typeof CONTENT): string[] {
  const map = new WorldMap(content.maps.get(content.balance.world.map));
  const kit = new Map(map.tiles.map((t) => [t.id, t.def.kit]));
  return worldSites(content).map((s) => kit.get(s.tile) ?? '');
}

/** Home on the street with scavenging, building, progression and the journal. */
function game(seed = 7) {
  const sim = new Simulation(seed);
  sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
  const p = registerPlayer(sim, CONTENT, H);
  registerClock(sim, CONTENT);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  inv.backpack.slots.fill(null);
  inv.stash!.slots.fill(null);
  const b = registerBuilding(sim, CONTENT, base, inv);
  const prog = registerProgression(sim, CONTENT, p, inv);
  registerScavenge(sim, CONTENT, p, inv);
  const j = registerJournal(sim, CONTENT, inv, base, p)!;
  const T = sim.c.Transform;
  const events: string[] = [];
  for (const k of ['journal/found', 'journal/set', 'journal/dug', 'journal/logged', 'journal/story'] as const)
    sim.events.on(k, (e) =>
      events.push(`${k}:${'entry' in e ? e.entry : 'set' in e ? e.set : 'stash' in e ? e.stash : 'id' in e ? e.id : e.name}`),
    );
  let interact = false;
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact });
      sim.step();
    }
  };
  const put = (x: number, z: number) => {
    T.x[p.eid] = T.px[p.eid] = x;
    T.z[p.eid] = T.pz[p.eid] = z;
  };
  const kits = kitsOf(CONTENT);
  /** Rook searches a container on a tile of this kit (the n-th such site). */
  const search = (kit: string, n = 0) => {
    const site = kits.map((k, i) => [k, i] as const).filter(([k, i]) => k === kit && J.kinds.includes(worldSites(CONTENT)[i]!.kind))[n]![1];
    sim.events.emit('scavenge/looted', { site, got: [], left: 0 });
  };
  const hold = (on: boolean) => (interact = on);
  return { sim, p, inv, b, prog, j, events, step, put, search, hold, base };
}

describe('the journal (B53): finding entries', () => {
  it('each map has about 40 entries, and every kit holds no more entries than it has containers', async () => {
    await loadMaps();
    for (const id of ['pinewood', 'harbor']) {
      const C = overlaid(CONTENT, id);
      const j = C.balance.journal!;
      const entries = j.sets.flatMap((s) => s.entries);
      expect(entries.length, id).toBeGreaterThanOrEqual(36);
      expect(entries.length, id).toBeLessThanOrEqual(44);
      const kits = kitsOf(C);
      const sites = worldSites(C);
      const containers = new Map<string, number>();
      sites.forEach((s, i) => j.kinds.includes(s.kind) && containers.set(kits[i]!, (containers.get(kits[i]!) ?? 0) + 1));
      const need = new Map<string, number>();
      for (const e of entries) need.set(e.kit, (need.get(e.kit) ?? 0) + 1);
      for (const [kit, n] of need) expect(containers.get(kit) ?? 0, `${id}: kit ${kit}`).toBeGreaterThanOrEqual(n);
      // Each set has a clue or a locked twist somewhere on the map, and the clues all point at stashes.
      expect(j.stashes.length, id).toBeGreaterThanOrEqual(3);
      expect(
        j.sets.some((s) => s.locked),
        id,
      ).toBe(true);
    }
  });

  it('every stash is reached on foot from home, dry and at street level', async () => {
    await loadMaps();
    for (const id of ['pinewood', 'harbor']) {
      const C = overlaid(CONTENT, id);
      const world = new World(C);
      const map = world.map;
      const kit = new BuildKit(`${id}-colliders`);
      const base = C.bases.get(C.nights.get(C.balance.world.night).base);
      const walls = new Map<string, BoxCollider[]>();
      for (const w of map.decks.walls()) {
        const d = map.decks.list.find((x) => x.id === w.deck)!;
        const t = map.tileAt(d.x, d.z)!;
        walls.set(t.id, [...(walls.get(t.id) ?? []), w]);
      }
      const byTile = new Map(map.tiles.map((t) => [t.id, [...tileColliders(kit, world.propsOf(t)), walls.get(t.id) ?? []]]));
      const j = C.balance.journal!;
      const targets = j.stashes.map((s) => ({ x: s.x, z: s.z, r: j.dig.reach - 0.4, label: s.id }));
      const issues = validateWorld(world, (t: Tile) => byTile.get(t.id) ?? [], { home: base.home, targets }, C.balance.world.checks);
      expect(
        issues.filter((i) => i.check === 'reach'),
        id,
      ).toEqual([]);
      for (const s of j.stashes) {
        expect(map.depthAt(s.x, s.z), s.id).toBeLessThan(C.balance.water.wade);
        expect(map.decks.at(s.x, s.z), s.id).toBeNull();
      }
    }
  }, 120_000);

  it("searching a kit's containers turns up its entries in order; a set completes with XP and unlocks its decor", () => {
    const g = game();
    const hale = J.sets.find((s) => s.id === 'hale-family')!;
    const spot = { structure: hale.reward.decor, x: Math.round(H.x - 2), z: Math.round(H.z + 8), rot: 0 as const };
    for (const c of CONTENT.structures.get(hale.reward.decor).cost) g.inv.stash!.add(c.item, c.count, g.inv.rules);
    expect(g.b.check(spot)).toBe('set');
    const xp0 = g.prog.xp() + g.prog.level() * 1e6;
    for (let i = 0; i < hale.entries.length; i++) {
      expect(g.j.complete('hale-family')).toBe(false);
      g.search('farm', i);
    }
    expect(hale.entries.map((e) => g.j.found(e.id) > 0)).toEqual(hale.entries.map(() => true));
    expect(g.events.filter((e) => e.startsWith('journal/found:'))).toEqual(hale.entries.map((e) => `journal/found:${e.id}`));
    expect(g.j.complete('hale-family')).toBe(true);
    expect(g.events).toContain('journal/set:hale-family');
    expect(g.prog.xp() + g.prog.level() * 1e6).toBeGreaterThan(xp0);
    expect(g.b.check(spot)).not.toBe('set');
    // The farm has no more entries: another search finds nothing new.
    const n = g.events.length;
    g.search('farm', 5);
    expect(g.events.slice(n).filter((e) => e.startsWith('journal/found'))).toEqual([]);
  });

  it('a clue pins its stash; holding E over it digs it up into the backpack, once', () => {
    const g = game();
    const stash = J.stashes.find((s) => s.id === 'hale-well')!;
    expect(g.j.known()).toEqual([]);
    g.sim.commands.push('journal/debugFind', { entry: 'hale-3' });
    g.step();
    expect(g.j.known().map((k) => k.stash.id)).toEqual(['hale-well']);
    g.put(stash.x + 0.5, stash.z);
    g.step(2);
    expect(g.j.diggable()?.id).toBe('hale-well');
    expect(g.base.claimed(stash.x + 0.5, stash.z)).toBe(true); // a container nearby gives way
    g.hold(true);
    g.step(Math.round((J.dig.hold - 0.5) / SIM_STEP));
    expect(g.j.known()[0]!.dug).toBe(false);
    expect(g.j.digging()).toBeGreaterThan(0.5);
    g.step(Math.round(1 / SIM_STEP));
    expect(g.j.known()[0]!.dug).toBe(true);
    for (const it of stash.items) expect(g.inv.backpack.count(it.item), it.item).toBe(it.count);
    g.step(Math.round((J.dig.hold + 1) / SIM_STEP));
    for (const it of stash.items) expect(g.inv.backpack.count(it.item), it.item).toBe(it.count);
    expect(g.j.diggable()).toBeNull();
    expect(g.j.tally('stash')).toBe(1);
  });

  it("Rook's logbook writes a line when its track reaches the mark; a survivor's story is written when they join", () => {
    const g = game();
    g.step();
    expect(g.j.logbook().map((l) => l.id)).toEqual(['log-start']);
    g.sim.events.emit('night/dawn', { night: 1, big: false, killed: 3, sent: 3, breaches: 0, bells: 0, bonus: 1 });
    expect(g.j.logbook().map((l) => l.id)).toEqual(['log-start', 'log-night-1']);
    expect(g.j.tally('clean-night')).toBe(1);
    expect(g.j.tally('quiet-night')).toBe(1);
    g.sim.events.emit('survivors/joined', { name: 'Ada', role: 'medic' });
    expect(g.j.stories()).toEqual([{ name: 'Ada', role: 'medic', day: 1 }]);
    expect(g.j.logbook().map((l) => l.id)).toContain('log-recruit-1');
    g.sim.events.emit('levels/raised', { level: 2, name: 'Workshop' });
    g.sim.events.emit('levels/raised', { level: 3, name: 'x' });
    expect(g.j.tally('level')).toBe(3);
    expect(g.j.logbook().map((l) => l.id)).toContain('log-level-2');
  });

  it('it all saves and loads: entries, sets, stashes dug, the logbook, stories and tallies', () => {
    const a = game();
    a.step();
    a.search('farm', 0);
    a.search('clinic', 0);
    a.sim.commands.push('journal/debugFind', { entry: 'hale-3' });
    a.step();
    a.sim.events.emit('survivors/joined', { name: 'Ada', role: 'cook' });
    const data = JSON.parse(JSON.stringify(saveParts(a.sim))) as Record<string, unknown>;
    const b = game();
    loadParts(b.sim, data);
    b.step();
    expect(b.j.found('hale-1')).toBeGreaterThan(0);
    expect(b.j.found('clinic-1')).toBeGreaterThan(0);
    expect(b.j.known().map((k) => k.stash.id)).toEqual(['hale-well']);
    expect(b.j.stories()).toEqual(a.j.stories());
    expect(b.j.logbook()).toEqual(a.j.logbook());
    expect(b.j.tally('entry')).toBe(3);
    expect(b.j.logbook().filter((l) => l.id === 'log-start')).toHaveLength(1); // not written twice
  });
});

/** A Storage in memory. */
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('challenges (B53): 3 daily and 2 weekly, seeded from the date', () => {
  const C = J.challenges;
  it('the same date always picks the same challenges; different days differ; each pick counts different things', () => {
    const days = Array.from({ length: 28 }, (_, i) => new Date(2026, 11, 1 + i, 12));
    const picks = days.map((d) =>
      pickChallenges(C, 'daily', dayKey(d))
        .map((c) => c.id)
        .join(),
    );
    expect(
      days.map((d) =>
        pickChallenges(C, 'daily', dayKey(d))
          .map((c) => c.id)
          .join(),
      ),
    ).toEqual(picks);
    expect(new Set(picks).size).toBeGreaterThan(10);
    for (const d of days) {
      const daily = pickChallenges(C, 'daily', dayKey(d));
      const weekly = pickChallenges(C, 'weekly', weekKey(d));
      expect(daily).toHaveLength(C.daily);
      expect(weekly).toHaveLength(C.weekly);
      expect(new Set(daily.map((c) => c.track)).size).toBe(C.daily);
      expect(daily.every((c) => c.kind === 'daily') && weekly.every((c) => c.kind === 'weekly')).toBe(true);
    }
    // A week runs Monday to Sunday.
    expect(weekKey(new Date(2026, 11, 4))).toBe('2026-11-30');
    expect(weekKey(new Date(2026, 11, 6, 23))).toBe('2026-11-30');
    expect(weekKey(new Date(2026, 11, 7, 0, 1))).toBe('2026-12-07');
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('progress counts toward today’s picks; finishing one adds its cosmetic to the account; a new day starts over', () => {
    const s = memory();
    const now = new Date(2026, 11, 4, 9);
    const board = challengeBoard(s, C, now);
    const c = board.daily[0]!.challenge;
    expect(recordChallenge(s, C, c.track, c.target - 1, now)).toEqual([]);
    expect(challengeBoard(s, C, now).daily[0]!.progress).toBe(c.target - 1);
    expect(readAccount(s).cosmetics).not.toContain(c.reward);
    expect(recordChallenge(s, C, c.track, 5, now).map((x) => x.id)).toContain(c.id);
    expect(challengeBoard(s, C, now).daily[0]).toMatchObject({ progress: c.target, done: true });
    expect(readAccount(s).cosmetics).toContain(c.reward);
    expect(recordChallenge(s, C, c.track, 1, now).map((x) => x.id)).not.toContain(c.id); // claimed once
    const tomorrow = new Date(2026, 11, 5, 9);
    const next = challengeBoard(s, C, tomorrow);
    expect(next.daily.every((v) => v.progress === 0 && !v.done)).toBe(true);
    expect(readAccount(s).cosmetics).toContain(c.reward); // cosmetics stay
  });
});
