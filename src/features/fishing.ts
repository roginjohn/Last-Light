import type { FeatureModule } from '../app/featureModule';
import { getBase } from '../sim/base';
import { registerFishing, type Fishing } from '../sim/fishing';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { FishingView, FishLogView } from '../ui/fishing/types';
import type { HudStore } from '../ui/store';
import { EN } from '../ui/strings/en';
import type * as FishingRender from '../render/features/fishing';

const F = EN.fishing;
/** Seconds the last catch (or what got away) stays on screen. */
const CARD = 3;
/** Frames between looks for water to cast into (the prompt). */
const LOOK_EVERY = 6;

type Prompt = NonNullable<HudStore['prompt']['value']>;
const same = (a: Prompt | null, b: Prompt | null) => !!a && !!b && a.key === b.key && a.text === b.text;

/**
 * Fishing (B27, GAME_PLAN §12, D8, mockup 28): with a rod, E (or the context button) at deep
 * water casts; a bite shows "Bite!", E hooks it, then holding E reels against the tension bar.
 * Quick fishing (a setting) skips the bar. Catches go to the bag and the fish log (Character page).
 */
export const fishing: FeatureModule = {
  id: 'fishing',
  description:
    'Fishing (B27): a rod made by hand, bait (worms dug from wet ground, fish chunks), casting from any shore or the Mirror Lake pier, a tension-bar fight (or quick fishing), lake and river species with a rare golden carp at dawn and dusk, junk with loot, the fish log, and a smoker for smoked fish.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, settings, onFrame, groundHeight, debugValue }) {
    const rook = playerOf(sim),
      inv = getInventory(sim);
    if (!rook || !inv || !sim.water) return;
    const f = registerFishing(sim, content, rook, inv);
    const water = sim.water;
    const surface = (x: number, z: number) => groundHeight(x, z) + water.depth(x, z);
    let fx: ReturnType<typeof FishingRender.createFishingFx> | null = null;
    void import('../render/features/fishing').then((m) => (fx = m.createFishingFx(scene, sim, f, rook.eid, surface)));

    const now = () => performance.now() / 1000;
    const feed = (text: string) => hud.pushFeed(text, '', now());
    const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
    let card: { view: FishingView; until: number } | null = null,
      tipped = false,
      caught = 0;
    const lost = (why: string) => {
      card = { view: { ...blank, phase: 'lost', title: F.lost[why] ?? '', detail: F.lostHow }, until: now() + CARD };
      if (!tipped && !f.quick()) [tipped] = [true, feed(F.feed.quickTip)];
    };
    sim.events.on('fishing/caught', (e) => {
      caught++;
      const list = e.items.map((i) => `${i.count} ${itemName(i.item).toLowerCase()}`).join(', ');
      card = { view: { ...blank, phase: 'caught', title: F.caught(e.name, e.kg), detail: list }, until: now() + CARD };
      feed(F.feed.caught(e.name.toLowerCase(), list));
    });
    sim.events.on('fishing/missed', () => lost('missed'));
    sim.events.on('fishing/escaped', () => lost('escaped'));
    sim.events.on('fishing/snapped', () => lost('snapped'));
    sim.events.on('fishing/stopped', (e) => feed(F.feed.stopped[e.why] ?? ''));

    let quick: boolean | null = null,
      frame = 0,
      canCast = false,
      mine: Prompt | null = null,
      logKey = -1;
    /** The prompt: ours only when nothing else (scavenging, repairs, crates) shows one. */
    const showPrompt = (next: Prompt | null) => {
      const current = hud.prompt.peek();
      if (current !== null && !same(current, mine)) return;
      if (next) hud.set(hud.prompt, next);
      else if (mine && same(current, mine)) hud.set(hud.prompt, null);
      mine = next;
    };
    onFrame((dt) => {
      // The setting can change any time: the sim hears it as a command (deterministic replays).
      if (settings.quickFish !== quick) sim.commands.push('fishing/rules', { quick: (quick = settings.quickFish) });
      fx?.update(dt);
      const touch = hud.inputMode.peek() === 'touch';
      const state = f.state();
      if (state === 'idle' && frame++ % LOOK_EVERY === 0) {
        const T = sim.c.Transform;
        const x = T.x[rook.eid] ?? 0,
          z = T.z[rook.eid] ?? 0;
        canCast = f.spotFrom(x, z) !== null && !getBase(sim)?.claimed(x, z); // something else takes E here (B28: filling the can)
      }
      showPrompt(promptFor(state, canCast, f));
      hud.set(hud.fishing, panel(f, state, touch) ?? (card && card.until > now() ? card.view : null));
      if (hud.menu.peek() === 'settings' && f.version() !== logKey) [logKey] = [f.version(), hud.set(hud.fishLog, logView(f, content))];
    });
    hud.set(hud.fishLog, logView(f, content));
    debugValue('fishing.state', () => f.state());
    debugValue('fishing.caught', () => caught);
    debugValue('fishing.bait', () => f.bait());
    debugValue('fishing.tension', () => Math.round((f.fight()?.tension ?? 0) * 100) / 100);
    debugValue('fishing.log', () => [...f.log()].map(([id, x]) => `${id}:${x.count}`).join(','));
  },
};

/** The context prompt: hook on a bite, reel in a fight, fish where Rook could cast. */
function promptFor(state: ReturnType<Fishing['state']>, canCast: boolean, f: Fishing): Prompt | null {
  if (state === 'bite') return { key: 'E', text: F.hook, detail: '' };
  if (state === 'fight') return { key: 'E', text: F.reel, detail: F.holdReel };
  return state === 'idle' && canCast ? { key: 'E', text: F.fish, detail: F.bait(f.bait()) } : null;
}

const blank: FishingView = { phase: 'wait', tension: 0, lo: 0, hi: 0, progress: 0, quick: false, title: '', detail: '' };

/** The panel while the line is out (null when it isn't). Tension in 2% steps: fewer re-renders. */
function panel(f: Fishing, state: ReturnType<Fishing['state']>, touch: boolean): FishingView | null {
  const key = touch ? F.tapKey : 'E';
  if (state === 'cast' || state === 'wait') return { ...blank, title: F.waiting, detail: '' };
  if (state === 'bite') return { ...blank, phase: 'bite', title: F.bite, detail: F.biteHow(key) };
  const fight = f.fight();
  if (state !== 'fight' || !fight) return null;
  const step = (x: number) => Math.round(x * 50) / 50;
  return {
    phase: 'fight',
    tension: step(fight.tension),
    lo: fight.lo,
    hi: fight.hi,
    progress: step(fight.progress),
    quick: fight.quick,
    title: F.reel,
    detail: fight.quick ? F.quickHow(key) : F.reelHow(key),
  };
}

/** The fish log for the Character page. */
function logView(f: Fishing, content: Parameters<FeatureModule['install']>[0]['content']): FishLogView {
  const r = content.balance.fishing;
  const kinds = [
    ...r.species.map((s) => ({ id: s.id, name: s.name, rare: !!s.rare, fish: true })),
    ...r.junkTable.map((j) => ({ id: j.id, name: j.name, rare: !!j.rare, fish: false })),
  ];
  const log = f.log();
  const rows = kinds
    .filter((k) => log.has(k.id))
    .map((k) => {
      const x = log.get(k.id) ?? { count: 0, best: 0 };
      return { id: k.id, name: k.name, count: x.count, best: k.fish && x.best > 0 ? `${x.best.toFixed(1)} kg` : '', rare: k.rare };
    });
  return { rows, found: rows.length, total: kinds.length };
}
