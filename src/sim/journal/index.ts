import { hasComponent } from 'bitecs';
import * as v from 'valibot';
import type { Content } from '../../content';
import { TRACKS } from '../../content/schemas/journal';
import { worldSites } from '../../world';
import { WorldMap } from '../../world/map';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { progressionOf } from '../progression';
import { getScavenge } from '../scavenge';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { peekZombies } from '../zombies';
import { setJournalHook } from './hook';

type Rules = NonNullable<Content['balance']['journal']>;
type JournalSet = Rules['sets'][number];
type JournalEntry = JournalSet['entries'][number];
type Stash = Rules['stashes'][number];
type Track = (typeof TRACKS)[number];

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): finds an entry (or the next one of a set) as if searched up. */
    'journal/debugFind': { entry?: string; set?: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A note, tape or photo was found (B53). */
    'journal/found': { entry: string; set: string; title: string; kind: JournalSet['kind']; clue: string | null };
    /** A set is complete: its XP is given and its decor can be built. */
    'journal/set': { set: string; name: string; decor: string; xp: number };
    /** A hidden stash was dug up. */
    'journal/dug': { stash: string; name: string; items: { item: string; count: number }[] };
    /** Rook wrote a line in his logbook. */
    'journal/logged': { id: string; title: string };
    /** A survivor's story was written when they joined. */
    'journal/story': { name: string; role: string };
    /** A track moved (the account's challenges count these, B53). */
    'journal/track': { track: Track; add: number };
  }
}

/** One survivor's story (by role, with their name), and the day it was written. */
interface Story {
  name: string;
  role: string;
  day: number;
}

/** The journal as the UI sees it (B53). */
export interface Journal {
  readonly rules: Rules;
  /** The day an entry was found, or 0. */
  found(entry: string): number;
  /** Entries found in a set. */
  count(set: string): number;
  complete(set: string): boolean;
  /** Stashes pointed to by a clue read, and whether each is dug up. */
  known(): { stash: Stash; dug: boolean }[];
  /** The stash Rook could dig now, or null. */
  diggable(): Stash | null;
  /** 0..1 while E is held over a stash, or null. */
  digging(): number | null;
  /** The logbook lines written, in order, with their day. */
  logbook(): { id: string; day: number }[];
  stories(): readonly Story[];
  /** How many times a track has moved in this game. */
  tally(track: Track): number;
  version(): number;
}

/** Tracks that are a level reached, not a count. */
const LEVELS: ReadonlySet<Track> = new Set(['level']);

/**
 * The journal (B53, GAME_PLAN §16, ADR 0058). Every container Rook searches on a tile turns up that
 * tile's kit's next unfound entry, in the order the sets list them, until the kit has none left: so
 * every entry can be found, and a map's ~40 are spread over its places. A complete set gives XP and
 * lets its decor piece be built at home. An entry can be a clue: its stash is pinned on the map, and
 * holding E over it digs it up. Rook's lineman logbook writes a line when a track (nights, masts, base
 * levels…) reaches its mark; a survivor who joins gets their role's story. Every track also goes out as
 * an event, so the account's daily and weekly challenges can count it outside the sim.
 */
export function registerJournal(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Journal | null {
  const rules = content.balance.journal;
  if (!rules) return null;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const kinds = new Set(rules.kinds);
  const map = new WorldMap(content.maps.get(content.balance.world.map));
  const kitOfTile = new Map(map.tiles.map((t) => [t.id, t.def.kit]));
  const tiles = worldSites(content).map((s) => s.tile);
  const setOf = new Map(rules.sets.flatMap((s) => s.entries.map((x) => [x.id, s] as const)));
  const entryOf = new Map(rules.sets.flatMap((s) => s.entries.map((x) => [x.id, x] as const)));
  const stashOf = new Map(rules.stashes.map((s) => [s.id, s]));

  const found = new Map<string, number>();
  const done = new Set<string>();
  const clued = new Set<string>();
  const dug = new Set<string>();
  const counts = new Map<Track, number>();
  const log: { id: string; day: number }[] = [];
  let stories: Story[] = [];
  let version = 0,
    held = 0,
    loud = false,
    started = false;
  const day = () => getClock(sim)?.day() ?? 1;
  const bump = () => version++;

  /** A track moves: the logbook writes any line it reached; the challenges hear of it. */
  const track = (t: Track, add = 1) => {
    if (add <= 0) return;
    const before = counts.get(t) ?? 0;
    const now = LEVELS.has(t) ? Math.max(before, add) : before + add;
    if (now === before) return;
    counts.set(t, now);
    bump();
    sim.events.emit('journal/track', { track: t, add: LEVELS.has(t) ? now - before : add });
    for (const l of rules.logbook)
      if (l.on === t && l.n <= now && !log.some((x) => x.id === l.id)) {
        log.push({ id: l.id, day: day() });
        sim.events.emit('journal/logged', { id: l.id, title: l.title });
      }
  };

  const complete = (set: JournalSet) => {
    if (done.has(set.id) || !set.entries.every((x) => found.has(x.id))) return;
    done.add(set.id);
    progressionOf(sim)?.earn(set.reward.xp, 'journal');
    sim.events.emit('journal/set', { set: set.id, name: set.name, decor: set.reward.decor, xp: set.reward.xp });
    track('set');
  };

  const find = (entry: JournalEntry) => {
    if (found.has(entry.id)) return;
    const set = setOf.get(entry.id)!;
    found.set(entry.id, day());
    if (entry.clue) clued.add(entry.clue);
    bump();
    sim.events.emit('journal/found', { entry: entry.id, set: set.id, title: entry.title, kind: set.kind, clue: entry.clue ?? null });
    track('entry');
    complete(set);
  };

  /** The kit's next entry not yet found (in the order the sets list them), or null. */
  const nextIn = (kit: string): JournalEntry | null => {
    for (const s of rules.sets) for (const x of s.entries) if (x.kit === kit && !found.has(x.id)) return x;
    return null;
  };

  sim.events.on('scavenge/looted', (ev) => {
    const site = getScavenge(sim)?.sites[ev.site];
    if (!site || !kinds.has(site.kind.id)) return;
    track('search');
    if (site.kind.id === 'car-trunk') track('trunk');
    const kit = kitOfTile.get(tiles[ev.site] ?? '');
    const next = kit ? nextIn(kit) : null;
    if (next) find(next);
  });
  sim.events.on('stealth/takedown', () => track('takedown'));
  sim.events.on('combat/death', (d) => {
    const z = peekZombies(sim);
    if (!z || !hasComponent(sim.world, d.target, z.Zombie)) return;
    if ((d.cause === 'hit' && d.attacker === e) || d.cause === 'trap') track('kill');
  });
  sim.events.on('arsenal/fired', (f) => {
    const p = getClock(sim)?.phase();
    if (f.gun && (p === 'night' || p === 'dusk')) loud = true;
  });
  sim.events.on('night/dawn', (n) => {
    track('night');
    if (!loud) track('quiet-night');
    if (n.breaches === 0) track('clean-night');
    if (n.big && n.breaches === 0) track('clean-big-night');
    loud = false;
  });
  sim.events.on('campaign/mast', () => track('mast'));
  sim.events.on('campaign/rescued', () => track('rescued'));
  sim.events.on('fishing/caught', (f) => !f.junk && track('fish'));
  sim.events.on('farming/harvested', () => track('harvest'));
  sim.events.on('craft/done', () => track('craft'));
  sim.events.on('trader/traded', () => track('trade'));
  sim.events.on('grid/repaired', () => track('grid'));
  sim.events.on('outpost/claimed', () => track('outpost'));
  sim.events.on('levels/raised', (l) => track('level', l.level));
  sim.events.on('survivors/joined', (s) => {
    if (rules.stories[s.role]) {
      stories = [...stories, { name: s.name, role: s.role, day: day() }];
      sim.events.emit('journal/story', { name: s.name, role: s.role });
    }
    track('recruit');
  });

  // Digging a stash up: hold E over a clued one with free hands.
  const diggable = (): Stash | null => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    for (const id of clued) {
      const s = stashOf.get(id);
      if (s && !dug.has(id) && Math.hypot(s.x - x, s.z - z) <= rules.dig.reach) return s;
    }
    return null;
  };
  base.claim((x, z) => {
    for (const id of clued) {
      const s = stashOf.get(id);
      if (s && !dug.has(id) && Math.hypot(s.x - x, s.z - z) <= rules.dig.reach) return true;
    }
    return false;
  });
  const dig = (ctx: SimContext) => {
    const s = diggable();
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint || player.Player.seated[e];
    if (!s || busy || combat.isDead(e) || !player.Player.interact[e]) return void (held = 0);
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < rules.dig.hold) return;
    held = 0;
    dug.add(s.id);
    const spill: { item: string; count: number }[] = [];
    for (const it of s.items) {
      const left = inventory.give(it.item, it.count);
      if (left > 0) spill.push({ item: it.item, count: left });
    }
    if (spill.length) inventory.drop(s.x, s.z, spill);
    bump();
    ctx.events.emit('journal/dug', { stash: s.id, name: s.name, items: s.items.map((i) => ({ ...i })) });
    track('stash');
  };

  sim.addSystem(
    'journal',
    (ctx) => {
      if (!started) {
        started = true;
        track('start');
      }
      for (const c of ctx.commands)
        if (c.type === 'journal/debugFind') {
          const p = c.payload;
          const x = p.entry ? entryOf.get(p.entry) : rules.sets.find((s) => s.id === p.set)?.entries.find((y) => !found.has(y.id));
          if (x) find(x);
        }
      dig(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  const Day = v.pipe(v.number(), v.integer(), v.minValue(1));
  persist(sim, {
    key: 'journal',
    schema: v.object({
      found: v.array(v.tuple([v.string(), Day])),
      done: v.array(v.string()),
      dug: v.array(v.string()),
      counts: v.record(v.string(), v.number()),
      log: v.array(v.tuple([v.string(), Day])),
      stories: v.array(v.object({ name: v.string(), role: v.string(), day: Day })),
      loud: v.optional(v.boolean(), false),
    }),
    save: () => ({
      found: [...found],
      done: [...done],
      dug: [...dug],
      counts: Object.fromEntries(counts),
      log: log.map((l) => [l.id, l.day] as [string, number]),
      stories: stories.map((s) => ({ ...s })),
      loud,
    }),
    load: (d) => {
      found.clear();
      clued.clear();
      for (const [id, n] of d.found) {
        const x = entryOf.get(id);
        if (!x) continue; // an entry since removed
        found.set(id, n);
        if (x.clue) clued.add(x.clue);
      }
      done.clear();
      for (const id of d.done) if (rules.sets.some((s) => s.id === id)) done.add(id);
      dug.clear();
      for (const id of d.dug) if (stashOf.has(id)) dug.add(id);
      counts.clear();
      for (const [k, n] of Object.entries(d.counts)) if ((TRACKS as readonly string[]).includes(k)) counts.set(k as Track, n);
      log.length = 0;
      for (const [id, n] of d.log) if (rules.logbook.some((l) => l.id === id)) log.push({ id, day: n });
      stories = d.stories.filter((s) => rules.stories[s.role]);
      loud = d.loud;
      started = true;
      held = 0;
      bump();
    },
  });

  setJournalHook(sim, {
    complete: (id) => done.has(id),
    pins: () =>
      rules.stashes
        .filter((s) => clued.has(s.id) && !dug.has(s.id))
        .map((s) => ({ id: `stash-${s.id}`, name: `${s.name} · ${s.hint}`, x: s.x, z: s.z })),
  });

  return {
    rules,
    found: (id) => found.get(id) ?? 0,
    count: (id) => rules.sets.find((s) => s.id === id)?.entries.filter((x) => found.has(x.id)).length ?? 0,
    complete: (id) => done.has(id),
    known: () => rules.stashes.filter((s) => clued.has(s.id)).map((stash) => ({ stash, dug: dug.has(stash.id) })),
    diggable,
    digging: () => (held > 0 ? Math.min(1, held / rules.dig.hold) : null),
    logbook: () => [...log],
    stories: () => stories,
    tally: (t) => counts.get(t) ?? 0,
    version: () => version,
  };
}
