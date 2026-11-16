import type { Content } from '../../content';
import type { Recipe } from '../../content/schemas';
import type { BaseHandle } from '../../sim/base';
import type { CraftRefusal, Crafting } from '../../sim/crafting';
import type { Inventory } from '../../sim/inventory';
import type { CraftView, PartView, RecipeView, TechView } from '../../ui/crafting/types';
import { EN } from '../../ui/strings/en';
import { weaponStats } from './shared';
import { textOf } from '../../content/text';

/**
 * The Crafting tab's view (B18), built from the sim. A chunk of its own, loaded just after startup:
 * nothing needs it until the inventory opens (the startup budget, B20).
 */
const C = EN.craft;

/** Stations in chip order: by hand first, then each station structure (content order). */
export const stationIds = (content: Content) => ['hand', ...content.structures.all.filter((s) => s.kind === 'station').map((s) => s.id)];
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
    output: { item: out.id, name: out.name, category: out.category, count: r.output.count, description: textOf('items', out.id) },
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
    description: textOf('tech', t.id),
    known,
    reason: known ? null : why(craft.checkLearn(id)),
    cost: t.cost.map((k) => part(content, craft, k)),
    unlocks,
  };
}

export function view(content: Content, craft: Crafting, inv: Inventory, base: BaseHandle | null): CraftView {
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
export function sourcesOf(content: Content, item: string): string[] {
  const tables = new Set(content.loot.all.filter((t) => t.entries.some((e) => e.item === item)).map((t) => t.id));
  const found = content.lootables.all.filter((l) => tables.has(l.loot)).map((l) => l.name.toLowerCase());
  const made = content.recipes.all
    .filter((r) => r.output.item === item && r.station !== 'hand')
    .map((r) => C.madeAt(stationName(content, r.station)));
  return [...new Set([...found, ...made])];
}
