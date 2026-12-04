import type { FeatureContext } from '../app/featureModule';
import type { Content } from '../content';
import { challengeBoard, recordChallenge, type ChallengeView } from '../save/challenges';
import { browserStorage, ownedCosmetics, readLook, wear } from '../save/look';
import { getBase } from '../sim/base';
import { getInventory } from '../sim/inventory';
import { registerJournal, type Journal } from '../sim/journal';
import { playerOf } from '../sim/player';
import type * as LooksRender from '../render/features/looks';
import type { ChallengeCard, JournalGroup, JournalRow, JournalView, LookCard } from '../ui/journal/types';
import { EN_JOURNAL as S } from '../ui/strings/enJournal';
import { EN_SURVIVORS } from '../ui/strings/enSurvivors';
import { feedOf, ownPrompt } from './prompt';

const fill = (text: string, name: string) => text.replaceAll('{name}', name);

/** The sets (by kind, then Rook's own pages, then the locked sets not yet begun). */
function groupsOf(content: Content, j: Journal): JournalGroup[] {
  const r = j.rules;
  const structureName = (id: string) => (content.structures.has(id) ? content.structures.get(id).name : id);
  const setRow = (s: (typeof r.sets)[number]): JournalRow => {
    const n = j.count(s.id);
    const done = j.complete(s.id);
    return {
      id: s.id,
      name: s.name,
      count: `${n} / ${s.entries.length}`,
      locked: false,
      done,
      entries: s.entries.map((e) => {
        const day = j.found(e.id);
        const stash = e.clue ? r.stashes.find((x) => x.id === e.clue) : undefined;
        const dug = stash && j.known().some((k) => k.stash.id === stash.id && k.dug);
        return {
          id: e.id,
          title: e.title,
          text: day ? e.text : '',
          by: day ? (e.by ?? '') : '',
          day: day ? S.day(day) : '',
          found: day > 0,
          clue: day && stash ? (dug ? S.dug(stash.name) : S.clue(stash.hint)) : '',
        };
      }),
      note: done ? S.rewarded(structureName(s.reward.decor)) : S.reward(s.reward.xp, structureName(s.reward.decor)),
    };
  };
  const begun = (s: (typeof r.sets)[number]) => !s.locked || j.count(s.id) > 0;
  const groups: JournalGroup[] = [];
  for (const kind of ['notes', 'tapes', 'photos'] as const) {
    const sets = r.sets.filter((s) => s.kind === kind && begun(s));
    if (!sets.length) continue;
    const found = sets.reduce((n, s) => n + j.count(s.id), 0),
      total = sets.reduce((n, s) => n + s.entries.length, 0);
    groups.push({ heading: `${S.kinds[kind]} · ${found} / ${total}`, rows: sets.map(setRow) });
  }
  const logLines = new Map(r.logbook.map((l) => [l.id, l]));
  const log = j
    .logbook()
    .slice()
    .reverse()
    .flatMap((l) => {
      const line = logLines.get(l.id);
      return line ? [{ id: l.id, title: line.title, text: line.text, by: 'Rook', day: S.day(l.day), found: true, clue: '' }] : [];
    });
  const stories = j.stories().map((s, i) => ({
    id: `story-${i}`,
    title: `${s.name} · ${EN_SURVIVORS.role[s.role as keyof typeof EN_SURVIVORS.role] ?? s.role}`,
    text: fill(r.stories[s.role] ?? '', s.name),
    by: '',
    day: S.day(s.day),
    found: true,
    clue: '',
  }));
  groups.push({
    heading: S.own,
    rows: [
      { id: 'logbook', name: S.logbook, count: S.auto, locked: false, done: false, entries: log, note: log.length ? '' : S.noLog },
      {
        id: 'stories',
        name: S.stories,
        count: String(stories.length),
        locked: false,
        done: false,
        entries: stories,
        note: stories.length ? '' : S.noStories,
      },
    ],
  });
  const locked = r.sets.filter((s) => !begun(s));
  if (locked.length)
    groups.push({
      heading: S.locked,
      rows: locked.map((s) => ({ id: s.id, name: s.name, count: S.unknown, locked: true, done: false, entries: [], note: '' })),
    });
  return groups;
}

const card = (content: Content, v: ChallengeView): ChallengeCard => ({
  id: v.challenge.id,
  text: v.challenge.text,
  track: v.challenge.track,
  progress: v.progress,
  target: v.challenge.target,
  done: v.done,
  reward: content.balance.journal?.cosmetics.find((c) => c.id === v.challenge.reward)?.name ?? v.challenge.reward,
});

/** Time to the next local midnight, and to the next Monday's. */
function resets(now: Date): { day: string; week: string } {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7 - ((now.getDay() + 6) % 7));
  const mins = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 60000));
  const hours = Math.max(0, Math.floor((monday.getTime() - now.getTime()) / 3600000));
  return { day: S.resets(Math.floor(mins / 60), mins % 60), week: S.weekResets(Math.floor(hours / 24), hours % 24) };
}

/** The Journal tab's view (B53, mockup 22). */
function journalView(content: Content, j: Journal, storage: Storage | null, now: Date): JournalView {
  const groups = groupsOf(content, j);
  const sets = j.rules.sets;
  const found = sets.reduce((n, s) => n + j.count(s.id), 0),
    total = sets.reduce((n, s) => n + s.entries.length, 0);
  const board = challengeBoard(storage, j.rules.challenges, now);
  const owned = ownedCosmetics(storage);
  const look = readLook(storage);
  const looks: LookCard[] = j.rules.cosmetics.map((c) => ({
    id: c.id,
    name: c.name,
    slot: c.slot,
    shape: c.shape,
    color: c.color,
    owned: owned.has(c.id),
    worn: (c.slot === 'rook' && look.rook === c.id) || (c.slot === 'scout' && look.scout === c.id),
  }));
  const r = resets(now);
  return {
    title: S.title(found, total),
    groups,
    challenges: {
      resets: r.day,
      weekResets: r.week,
      daily: board.daily.map((v) => card(content, v)),
      weekly: board.weekly.map((v) => card(content, v)),
      looks,
    },
  };
}

/** The journal's body (B53): loaded after startup; its save slice waits for it. */
export function installJournal({ sim, content, scene, hud, onFrame, debugValue }: FeatureContext): void {
  const base = getBase(sim),
    inv = getInventory(sim),
    rook = playerOf(sim);
  if (!base || !inv || !rook) return;
  const j = registerJournal(sim, content, inv, base, rook);
  if (!j) return;
  const storage = browserStorage();
  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  let dirty = 1;

  sim.events.on('journal/found', (e) => {
    feed(S.feed.found(e.title));
    const stash = e.clue ? j.rules.stashes.find((s) => s.id === e.clue) : undefined;
    if (stash) feed(S.feed.clue(stash.hint));
  });
  sim.events.on('journal/set', (e) => feed(S.feed.set(e.name, e.xp)));
  sim.events.on('journal/dug', (e) => feed(S.feed.dug(e.name, e.items.map((i) => `${i.count} ${itemName(i.item)}`).join(', '))));
  // Rook's logbook lines echo what the feed has just said (a level, a night), so they wait for a quiet feed
  // rather than push those lines out of its four.
  const logged: string[] = [];
  sim.events.on('journal/logged', (e) => logged.push(S.feed.logged(e.title)));
  // The account's challenges count what happens in any game (outside the sim: they read the date).
  sim.events.on('journal/track', (e) => {
    for (const c of recordChallenge(storage, j.rules.challenges, e.track, e.add, new Date())) {
      const reward = j.rules.cosmetics.find((x) => x.id === c.reward)?.name ?? c.reward;
      feed(S.feed.challenge(c.text, reward));
    }
    dirty++;
  });

  // What Rook and Scout wear: put on once the looks chunk is in, and again if a rig is rebuilt.
  let looks: ReturnType<typeof LooksRender.createLooks> | null = null;
  let lookKey = '';
  void import('../render/features/looks').then((m) => (looks = m.createLooks(scene, content)));
  hud.actions.journal = {
    wear: (slot, id) => {
      wear(storage, slot, id);
      lookKey = '';
      dirty++;
    },
  };

  const show = ownPrompt(hud);
  let key = '',
    every = 0;
  onFrame((dt) => {
    const s = j.diggable();
    const p = j.digging();
    show(s ? { key: 'E', text: S.prompt.dig(s.name), detail: 'hold', progress: p ?? 0 } : null);
    const line = hud.feed.peek().length === 0 ? logged.shift() : undefined;
    if (line) feed(line);
    // Looks: checked about once a second (a rig rebuilt after a respawn gets them back).
    if ((every -= dt) <= 0 && looks) {
      every = 1;
      const look = readLook(storage);
      const next = `${look.rook}|${look.scout}|${scene.children.length}`;
      if (next !== lookKey) {
        lookKey = next;
        looks.apply(look);
      }
    }
    // The Journal tab: rebuilt while the inventory is open, when something it shows changed (or the minute did).
    if (hud.menu.peek() !== 'inventory' && hud.journal.peek()) return;
    const now = new Date();
    const next = `${j.version()}|${dirty}|${now.getMinutes()}`;
    if (next === key) return;
    key = next;
    hud.journal.value = journalView(content, j, storage, now);
  });
  debugValue('journal', () => `${j.rules.sets.reduce((n, s) => n + j.count(s.id), 0)}:${j.known().length}:${j.logbook().length}`);
}
