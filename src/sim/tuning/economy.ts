import type { Content } from '../../content';

/** Items by id. */
export type Stock = Record<string, number>;

/**
 * Economy curves (B57, ADR 0062): what a day of scavenging is worth on average, from the real loot
 * tables. `searches` is how many of each lootable a day's player opens or works (a tree chop or a
 * rock strike counts once per use). Logs are sawn into planks at the sawhorse's rate.
 */
export function expectedYield(content: Content, table: string, scale = 1): Stock {
  const t = content.loot.get(table);
  const total = t.entries.reduce((n, e) => n + e.weight, 0) || 1;
  const out: Stock = {};
  for (const e of t.entries) out[e.item] = (out[e.item] ?? 0) + ((t.rolls * e.weight) / total) * ((e.min + e.max) / 2) * scale;
  return out;
}

/** Planks a log saws into (the sawhorse's recipe; 1 by hand if there's none). */
export function planksPerLog(content: Content): number {
  const best = content.recipes.all.filter((r) => r.output.item === 'planks' && r.inputs.length === 1 && r.inputs[0]!.item === 'logs');
  return Math.max(1, ...best.map((r) => r.output.count / r.inputs[0]!.count));
}

/** A day's average haul: the searches' yields × the run's loot scale, logs sawn into planks. */
export function dailyIncome(content: Content, searches: Readonly<Record<string, number>>, loot = 1): Stock {
  const out: Stock = {};
  for (const [lootable, n] of Object.entries(searches)) {
    if (!n || !content.lootables.has(lootable)) continue;
    const y = expectedYield(content, content.lootables.get(lootable).loot, loot);
    for (const [item, k] of Object.entries(y)) out[item] = (out[item] ?? 0) + k * n;
  }
  if (out.logs) {
    out.planks = (out.planks ?? 0) + out.logs * planksPerLog(content);
    delete out.logs;
  }
  return out;
}

/** Whether `stock` covers `cost`. */
export const affords = (stock: Stock, cost: readonly { item: string; count: number }[]): boolean =>
  cost.every((c) => (stock[c.item] ?? 0) >= c.count);

/** Takes `cost` from `stock` (in place). */
export function pay(stock: Stock, cost: readonly { item: string; count: number }[]): void {
  for (const c of cost) stock[c.item] = (stock[c.item] ?? 0) - c.count;
}

/** Days of income a cost takes, by its scarcest item (Infinity if an item never comes in). */
export function daysFor(income: Stock, cost: readonly { item: string; count: number }[]): number {
  return Math.max(0, ...cost.map((c) => (income[c.item] ? c.count / income[c.item]! : Infinity)));
}
