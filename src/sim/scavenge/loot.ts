import type { Rng } from '../../core/rng';
import type { LootTable } from '../../content/schemas';

export interface Found {
  item: string;
  count: number;
}

/**
 * Rolls a loot table (B14, GAME_PLAN §9): `rolls` weighted picks, each a count in [min, max].
 * `amount` (0..1] near home, × the run's scarcity knob, B39) scales both the number of rolls and the counts, never below one of each (scarcity
 * near home). The same item from several rolls is merged. Deterministic for a given `rng` state.
 */
export function rollLoot(table: LootTable, rng: Rng, amount = 1): Found[] {
  const total = table.entries.reduce((n, e) => n + e.weight, 0);
  const rolls = table.rolls === 0 ? 0 : Math.max(1, Math.round(table.rolls * amount));
  const out: Found[] = [];
  for (let r = 0; r < rolls; r++) {
    let pick = rng.next() * total;
    const entry = table.entries.find((e) => (pick -= e.weight) < 0) ?? table.entries[table.entries.length - 1]!;
    const count = Math.max(1, Math.round(rng.int(entry.min, entry.max) * amount));
    const same = out.find((f) => f.item === entry.item);
    if (same) same.count += count;
    else out.push({ item: entry.item, count });
  }
  return out;
}
