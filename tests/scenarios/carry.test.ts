import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { registerBase } from '../../src/sim/base';
import { blueprintsOf } from '../../src/sim/crafting/tech';
import { registerInventory } from '../../src/sim/inventory';
import { registerPlayer } from '../../src/sim/player';
import { registerProgression } from '../../src/sim/progression';
import { carriedOf, carryInto } from '../../src/sim/progression/carry';
import { modifiersOf } from '../../src/sim/progression/modifiers';
import { Simulation } from '../../src/sim/simulation';
import { mergeAccount, EMPTY_ACCOUNT } from '../../src/save/account';

function game(seed: number) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
  registerBase(sim, CONTENT, 'pinewood-home', p);
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const prog = registerProgression(sim, CONTENT, p, inv);
  return { sim, prog };
}

const perk = CONTENT.skills.all.find((s) => s.modifiers.length > 0)!;
const blueprint = CONTENT.recipes.all.find((r) => r.blueprint)!;

describe('account-wide carry-over (B52, GAME_PLAN §10 layer 5)', () => {
  it('a new game on any map starts with the perks and blueprints earned before, and nothing else', () => {
    const old = game(1);
    old.prog.grant([perk.id]);
    blueprintsOf(old.sim).add(blueprint.id);
    const account = mergeAccount(EMPTY_ACCOUNT, carriedOf(old.sim));
    expect(account.perks).toEqual([perk.id]);
    expect(account.blueprints).toEqual([blueprint.id]);

    const fresh = game(2);
    expect(carryInto(fresh.sim, CONTENT, account)).toEqual({ perks: 1, blueprints: 1 });
    expect(fresh.prog.has(perk.id)).toBe(true);
    expect(blueprintsOf(fresh.sim).has(blueprint.id)).toBe(true);
    const stat = perk.modifiers[0]!.stat;
    expect(modifiersOf(fresh.sim).apply(stat, 10)).toBe(modifiersOf(old.sim).apply(stat, 10)); // the perk works
    // XP, levels and points start over.
    expect([fresh.prog.level(), fresh.prog.xp(), fresh.prog.points()]).toEqual([1, 0, 0]);
  });

  it('unknown ids are left out, and carrying twice adds nothing', () => {
    const g = game(3);
    const account = { perks: [perk.id, 'retired-perk'], blueprints: [blueprint.id, 'retired-recipe'] };
    expect(carryInto(g.sim, CONTENT, account)).toEqual({ perks: 1, blueprints: 1 });
    expect(carryInto(g.sim, CONTENT, account)).toEqual({ perks: 0, blueprints: 0 });
    expect(g.prog.perks()).toEqual([perk.id]);
  });
});
