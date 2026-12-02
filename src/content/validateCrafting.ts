import type { Item, Perk, Recipe, Structure, Tech } from './schemas';

interface Entry<T> {
  file: string;
  index: number;
  entry: T;
}
interface Issue {
  file: string;
  where: string;
  message: string;
}

/**
 * The tech tree's cycle check (B18): returns the ids in a cycle (each listed once, in walk order),
 * or [] when every node can be reached by learning its parents first.
 */
export function techCycle(nodes: readonly { id: string; requires: readonly string[] }[]): string[] {
  const parents = new Map(nodes.map((n) => [n.id, n.requires]));
  const state = new Map<string, 'walking' | 'done'>();
  const path: string[] = [];
  const walk = (id: string): string[] => {
    const s = state.get(id);
    if (s === 'done' || !parents.has(id)) return [];
    if (s === 'walking') return path.slice(path.indexOf(id));
    state.set(id, 'walking');
    path.push(id);
    for (const p of parents.get(id) ?? []) {
      const cycle = walk(p);
      if (cycle.length) return cycle;
    }
    path.pop();
    state.set(id, 'done');
    return [];
  };
  for (const n of nodes) {
    const cycle = walk(n.id);
    if (cycle.length) return cycle;
  }
  return [];
}

/**
 * Crafting content (B18): recipe items, stations and tech exist; outputs fit one stack; stations
 * have a model and nothing else does; tech parents exist and the tree is acyclic; the starting
 * tech exists.
 */
export function checkCrafting(
  c: { recipes: Entry<Recipe>[]; tech: Entry<Tech>[]; structures: Entry<Structure>[] },
  items: Map<string, Item>,
  known: readonly string[] | undefined,
  issues: Issue[],
): void {
  const tech = new Set(c.tech.map((t) => t.entry.id));
  const stations = new Set(c.structures.filter((s) => s.entry.kind === 'station').map((s) => s.entry.id));
  const item = (file: string, where: string, id: string) => {
    if (!items.has(id)) issues.push({ file, where, message: `unknown item "${id}"` });
  };
  const techRef = (file: string, where: string, id: string | undefined) => {
    if (id !== undefined && !tech.has(id)) issues.push({ file, where, message: `unknown tech "${id}"` });
  };
  for (const { file, index, entry } of c.recipes) {
    const at = `[${index}]`;
    if (entry.station !== 'hand' && !stations.has(entry.station))
      issues.push({ file, where: `${at}.station`, message: `"${entry.station}" is neither "hand" nor a station structure` });
    techRef(file, `${at}.tech`, entry.tech);
    entry.inputs.forEach((k, i) => item(file, `${at}.inputs[${i}].item`, k.item));
    item(file, `${at}.output.item`, entry.output.item);
    const out = items.get(entry.output.item);
    if (out && entry.output.count > out.stack)
      issues.push({ file, where: `${at}.output.count`, message: `more than one stack of "${entry.output.item}" (${out.stack})` });
  }
  for (const { file, index, entry } of c.structures) {
    techRef(file, `[${index}].tech`, entry.tech);
    checkPiece(file, `[${index}]`, entry, issues);
    entry.trap?.rearm.forEach((k, i) => item(file, `[${index}].trap.rearm[${i}].item`, k.item));
  }
  for (const { file, index, entry } of c.tech) {
    entry.requires.forEach((p, i) => techRef(file, `[${index}].requires[${i}]`, p));
    entry.cost.forEach((k, i) => item(file, `[${index}].cost[${i}].item`, k.item));
  }
  const cycle = techCycle(c.tech.map((t) => t.entry));
  if (cycle.length) issues.push({ file: c.tech[0]?.file ?? 'tech', where: '', message: `tech tree has a cycle: ${cycle.join(' → ')}` });
  known?.forEach((id, i) => techRef('balance/crafting.json', `.known[${i}]`, id));
}

/** What each kind of piece needs (B18, B23): a model unless it's a wall or gate, and its own data. */
function checkPiece(file: string, where: string, s: Structure, issues: Issue[]): void {
  const piece = s.kind !== 'wall' && s.kind !== 'gate';
  const rules: [boolean, string][] = [
    [piece === (s.model !== undefined), piece ? `a ${s.kind} needs a "model"` : 'walls and gates have no "model"'],
    [(s.kind === 'trap') === (s.trap !== undefined), s.kind === 'trap' ? 'a trap needs "trap"' : 'only traps have "trap"'],
    ...powerRules(s),
  ];
  for (const [ok, message] of rules) if (!ok) issues.push({ file, where, message });
}

function powerRules(s: Structure): [boolean, string][] {
  const role = s.power?.role;
  return [
    // A "load" power piece is a device that draws power without lighting anything (B42: the sprinkler).
    [s.kind !== 'power' || role !== undefined, 'a power piece needs "power" (generator, solar, battery or load)'],
    [s.kind !== 'light' || (role === 'load' && s.light !== undefined), 'a light needs "light" and "power" with role "load"'],
    [role === undefined || s.kind === 'power' || s.kind === 'light', 'only power pieces and lights have "power"'],
    [s.light === undefined || s.kind === 'light', 'only lights have "light"'],
    [role !== 'battery' || s.power?.capacity !== undefined, 'a battery needs a "capacity"'],
  ];
}

/**
 * Progression content (B20): every tree's tiers run 1, 2, 3… with no gaps (tier n needs n − 1 perks
 * of the tree); blueprints teach real blueprint recipes, and every blueprint recipe can be learned.
 */
export function checkProgression(c: { skills: Entry<Perk>[]; items: Entry<Item>[]; recipes: Entry<Recipe>[] }, issues: Issue[]): void {
  const tiers = new Map<string, number[]>();
  for (const { entry } of c.skills) tiers.set(entry.tree, [...(tiers.get(entry.tree) ?? []), entry.tier]);
  for (const { file, index, entry } of c.skills) {
    const below = tiers.get(entry.tree) ?? [];
    for (let t = 1; t < entry.tier; t++)
      if (!below.includes(t))
        issues.push({ file, where: `[${index}].tier`, message: `tier ${entry.tier} in ${entry.tree} has no tier ${t} below it` });
  }
  const recipes = new Map(c.recipes.map((r) => [r.entry.id, r.entry]));
  const taught = new Set<string>();
  for (const { file, index, entry } of c.items) {
    if (entry.blueprint === undefined) continue;
    const r = recipes.get(entry.blueprint);
    if (!r) issues.push({ file, where: `[${index}].blueprint`, message: `unknown recipe "${entry.blueprint}"` });
    else if (!r.blueprint)
      issues.push({ file, where: `[${index}].blueprint`, message: `recipe "${entry.blueprint}" doesn't need a blueprint` });
    else taught.add(r.id);
    if (entry.category !== 'blueprint')
      issues.push({ file, where: `[${index}].category`, message: 'a blueprint item has category "blueprint"' });
  }
  for (const { file, index, entry } of c.recipes)
    if (entry.blueprint && !taught.has(entry.id))
      issues.push({ file, where: `[${index}].blueprint`, message: `no blueprint item teaches "${entry.id}"` });
}
