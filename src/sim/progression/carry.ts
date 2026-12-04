import type { Content } from '../../content';
import { blueprintsOf } from '../crafting/tech';
import type { Simulation } from '../simulation';
import { progressionOf } from '.';

/** What carries from a game to the account (B52): its perks and the blueprints it learned. */
export function carriedOf(sim: Simulation): { perks: string[]; blueprints: string[] } {
  return { perks: progressionOf(sim)?.perks() ?? [], blueprints: [...blueprintsOf(sim)] };
}

/**
 * A new game starts with the account's perks and blueprints (B52, GAME_PLAN §10 layer 5): free perks,
 * known recipes. Ids the content no longer has are left out. Nothing else carries: XP, levels and
 * points start over, and bases, loot and the backpack stay with their game. Returns what was added.
 */
export function carryInto(
  sim: Simulation,
  content: Content,
  account: { perks: readonly string[]; blueprints: readonly string[] },
): { perks: number; blueprints: number } {
  const perks = progressionOf(sim)?.grant(account.perks) ?? 0;
  const known = blueprintsOf(sim);
  let blueprints = 0;
  for (const r of account.blueprints) {
    if (!content.recipes.has(r) || known.has(r)) continue;
    known.add(r);
    blueprints++;
  }
  return { perks, blueprints };
}
