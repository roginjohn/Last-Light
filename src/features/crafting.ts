import type { FeatureModule } from '../app/featureModule';
import type { Content } from '../content';
import type { Recipe } from '../content/schemas';
import { getBase, type BaseHandle } from '../sim/base';
import { registerCrafting, type CraftRefusal, type Crafting } from '../sim/crafting';
import { getInventory, type Inventory } from '../sim/inventory';
import type { CraftView, PartView, RecipeView, TechView, TrackView } from '../ui/crafting/types';
import { EN } from '../ui/strings/en';
import { weaponStats } from './inventory';

const C = EN.craft;

/** Stations in chip order: by hand first, then each station structure (content order). */
const stationIds = (content: Content) => ['hand', ...content.structures.all.filter((s) => s.kind === 'station').map((s) => s.id)];
const stationName = (content: Content, id: string) => (id === 'hand' ? C.hand : content.structures.get(id).name);
const why = (r: CraftRefusal | null) => (r ? (C.reasons[r] ?? r) : null);

function part(content: Content, craft: Crafting, k: { item: string; count: number }): PartView {
  const item = content.items.get(k.item);
  return { item: k.item, name: item.name, category: item.category, need: k.count, have: craft.have(k.item) };
}

function recipeView(content: Content, craft: Crafting, r: Recipe): RecipeView {
  const out = content.items.get(r.output.item);
  const parts = r.inputs.map((k) => part(content, craft, k));
  const hand = craft.hand();
  const mine = hand?.recipe === r.id;
  return {
    id: r.id,
    name: r.name,
    group: C.groups[r.group] ?? r.group,
    station: r.station,
    stationName: stationName(content, r.station),
    time: r.time,
    output: { item: out.id, name: out.name, category: out.category, count: r.output.count, description: out.description },
    parts,
    reason: why(craft.check(r.id)),
    missing: parts.find((p) => p.have < p.need)?.item ?? null,
    stats: content.weapons.has(out.id) ? weaponStats(content.weapons.get(out.id), content.weapons.get(out.id).durability) : [],
    progress: mine && hand ? hand.progress / r.time : 0,
    holding: mine && !!hand?.holding,
  };
}

function techView(content: Content, craft: Crafting, id: string): TechView {
  const t = content.tech.get(id);
  const unlocks = [
    ...content.structures.all.filter((s) => s.tech === id).map((s) => s.name),
    ...content.recipes.all.filter((r) => r.tech === id).map((r) => r.name),
  ];
  const known = craft.knows(id);
  return {
    id,
    name: t.name,
    description: t.description,
    known,
    reason: known ? null : why(craft.checkLearn(id)),
    cost: t.cost.map((k) => part(content, craft, k)),
    unlocks,
  };
}

function view(content: Content, craft: Crafting, inv: Inventory, base: BaseHandle | null): CraftView {
  const order = stationIds(content);
  const recipes = [...content.recipes.all].sort(
    (a, b) => order.indexOf(a.station) - order.indexOf(b.station) || (a.name < b.name ? -1 : 1),
  );
  return {
    chips: order.map((id) => ({ id, name: stationName(content, id), ok: id === 'hand' || (base?.standingOf(id) ?? 0) > 0 })),
    recipes: recipes.map((r) => recipeView(content, craft, r)),
    jobs: order.slice(1).flatMap((station) => {
      const benches = base?.standingOf(station) ?? 0;
      return craft.queue(station).map((j, index) => {
        const r = content.recipes.get(j.recipe);
        return {
          station,
          stationName: stationName(content, station),
          index,
          name: r.output.count > 1 ? `${r.name} ×${r.output.count}` : r.name,
          progress: j.progress / r.time,
          working: index < benches,
          blocked: j.blocked,
        };
      });
    }),
    tech: byDepth(content).map((t) => techView(content, craft, t.id)),
    atHome: inv.stashReachable(),
  };
}

/** Tech nodes in tree order: roots first, then each node after its parents (the tree is acyclic). */
function byDepth(content: Content) {
  const depth = new Map<string, number>();
  const of = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const d = Math.max(0, ...content.tech.get(id).requires.map((p) => of(p) + 1));
    depth.set(id, d);
    return d;
  };
  return [...content.tech.all].sort((a, b) => of(a.id) - of(b.id) || (a.name < b.name ? -1 : 1));
}

/** Where an item can be found (lootables whose table drops it) or made (recipes): the "Track on map" hook until the map screen (B32). */
function sourcesOf(content: Content, item: string): string[] {
  const tables = new Set(content.loot.all.filter((t) => t.entries.some((e) => e.item === item)).map((t) => t.id));
  const found = content.lootables.all.filter((l) => tables.has(l.loot)).map((l) => l.name.toLowerCase());
  const made = content.recipes.all
    .filter((r) => r.output.item === item && r.station !== 'hand')
    .map((r) => C.madeAt(stationName(content, r.station)));
  return [...new Set([...found, ...made])];
}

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
      item && content.items.has(item) ? { item, name: nameOf(item), have: craft.have(item), sources: sourcesOf(content, item) } : null;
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
      hud.craft.value = view(content, craft, inv, base);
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
