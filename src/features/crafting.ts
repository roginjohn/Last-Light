import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import { getBase } from '../sim/base';
import { registerCrafting, type CraftRefusal } from '../sim/crafting';
import { getInventory } from '../sim/inventory';
import type { TrackView } from '../ui/crafting/types';
import { EN } from '../ui/strings/en';
import type * as CraftingViews from './views/craftingView';

const C = EN.craft;

/** Stations in chip order: by hand first, then each station structure (content order). */
const stationIds = (content: Content) => ['hand', ...content.structures.all.filter((s) => s.kind === 'station').map((s) => s.id)];
type Views = typeof CraftingViews;
const why = (r: CraftRefusal | null) => (r ? (C.reasons[r] ?? r) : null);

/**
 * Crafting (B18, GAME_PLAN §10, mockups 08 and 39): the Crafting tab of the inventory (recipes with
 * station chips, what each needs and what you have, hold to craft by hand, queue at a station,
 * the stations-working list and the tech tree), station work that runs while Rook is away, feed
 * lines, and "Track": a pinned item in the HUD with where it can be found, until the map arrives.
 */
export const crafting: FeatureModule = {
  id: 'crafting',
  description:
    'Crafting (B18): recipes by hand (hold to craft) and at stations built at home (sawhorse, kitchen, workbench I; queued, they work while you’re away), a small tech tree, atomic crafts, and Track for missing parts.',
  defaultEnabled: true,
  install({ sim, content, hud, onFrame, debugValue }) {
    const inv = getInventory(sim);
    if (!inv) return;
    const base = getBase(sim) ?? null;
    const craft = registerCrafting(sim, content, inv, base);
    let views: Views | null = null;
    void import('./views/craftingView').then((m) => (views = m));
    let last = '';
    const feed = (text: string) => {
      last = text;
      hud.pushFeed(text, '', performance.now() / 1000);
    };
    const nameOf = (item: string) => content.items.get(item).name;
    sim.events.on('craft/done', (e) =>
      feed(
        e.where === 'stash' && content.recipes.get(e.recipe).station !== 'hand'
          ? C.feed.finished(nameOf(e.item), e.count)
          : C.feed.crafted(nameOf(e.item), e.count),
      ),
    );
    sim.events.on('craft/refused', (e) => feed(why(e.reason) ?? ''));
    sim.events.on('craft/learned', (e) => feed(C.feed.learned(content.tech.get(e.tech).name)));

    const track = (item: string | null): TrackView | null =>
      item && content.items.has(item)
        ? { item, name: nameOf(item), have: craft.have(item), sources: views?.sourcesOf(content, item) ?? [] }
        : null;
    hud.actions.craft = {
      hold: (recipe) => sim.commands.push('craft/hold', { recipe }),
      queue: (recipe) => sim.commands.push('craft/queue', { recipe }),
      cancel: (station, index) => sim.commands.push('craft/cancel', { station, index }),
      learn: (tech) => sim.commands.push('craft/learn', { tech }),
      track: (item) => (hud.tracking.value = track(item)),
    };

    let key = '';
    let tracked = -1;
    onFrame(() => {
      // A tracked item that turns up: say so and stop tracking.
      const t = hud.tracking.peek();
      if (t) {
        const have = inv.backpack.count(t.item) + (inv.stash?.count(t.item) ?? 0);
        if (tracked >= 0 && have > tracked) {
          feed(C.feed.found(t.name));
          hud.tracking.value = null;
          tracked = -1;
        } else tracked = have;
      } else tracked = -1;
      if (hud.menu.peek() !== 'inventory') return;
      // Rebuild only when something shown changed (station progress in 2% steps).
      const jobs = stationIds(content)
        .map((s) => craft.queue(s).map((j) => Math.floor(j.progress * 50)))
        .join();
      const hand = craft.hand();
      const next = `${craft.version()}|${inv.version()}|${inv.stashReachable()}|${stationIds(content).map((s) => base?.standingOf(s) ?? 0)}|${jobs}|${hand ? Math.floor(hand.progress * 20) : -1}`;
      if (next === key && hud.craft.peek()) return;
      key = next;
      if (!views) return; // the view's chunk is still loading (a moment after startup)
      hud.craft.value = views.view(content, craft, inv, base);
    });
    debugValue('craft.last', () => last);
    debugValue('craft.tech', () =>
      content.tech.all
        .filter((t) => craft.knows(t.id))
        .map((t) => t.id)
        .join(','),
    );
    debugValue('craft.jobs', () => stationIds(content).reduce((n, s) => n + craft.queue(s).length, 0));
    debugValue('craft.hand', () => {
      const h = craft.hand();
      return h ? `${h.recipe} ${h.progress.toFixed(1)}${h.holding ? ' held' : ''}` : 'none';
    });
  },
};
