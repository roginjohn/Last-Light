import { hasComponent } from 'bitecs';
import type { Content } from '../../content';
import type { Role } from '../../content/schemas/survivors';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { type PlayerHandle } from '../player';
import { modifiersOf } from '../progression/modifiers';
import { rollLoot } from '../scavenge/loot';
import type { SimContext, Simulation } from '../simulation';
import type { DayPhase } from '../time';
import { peekZombies } from '../zombies';
import { levelOf } from '../base/levelHook';

/** A survivor living at the base (B40). */
export interface Survivor {
  name: string;
  role: Role;
  x: number;
  z: number;
  /** Ate at the last dawn. */
  fed: boolean;
  /** Dawns left injured (0 = well). */
  injured: number;
}

/** One line of the dawn report: who, their role, and what their night's work came to (`amount`, by role). */
export interface DawnLine {
  name: string;
  role: Role;
  /** Their effect this dawn (1, or the neglected share). */
  effect: number;
  /** Mechanic: HP restored; medic: HP healed; scavenger and fisher: items; farmer: beds watered; guard: shots; cook: 0. */
  amount: number;
  /** Didn't eat: the stash had no food for them. */
  hungry: boolean;
}

type Rules = NonNullable<Content['balance']['survivors']>;
interface Deps {
  rules: Rules;
  people: Survivor[];
  inventory: Inventory;
  base: BaseHandle;
  player: PlayerHandle;
  effectOf: (s: Survivor, i: number) => number;
  bump: () => void;
}

/**
 * The survivors' work that lands at dawn, and the guard's at night (B40, GAME_PLAN §8.5). Each dawn
 * they eat from the stash (the cook stretches meals), then: the mechanic undoes a share of the
 * night's damage to walls still standing; the medic heals Rook, mends the injured and cures an
 * infection; the scavenger brings a bundle and the fisher a small catch into the stash; the farmer
 * waters the beds. The cook's better meals are a standing modifier (hunger, stamina).
 */
export function dawnWork(sim: Simulation, content: Content, d: Deps) {
  const { rules, people, inventory, base } = d;
  const rng = sim.rng.fork('survivors/dawn');
  const combat = getCombat(sim, content);
  const mods = modifiersOf(sim);
  const W = base.walls;
  let dusk: number[] = [],
    shot = 0,
    shots = 0;

  const best = (role: Role) => people.reduce((m, s, i) => (s.role === role ? Math.max(m, d.effectOf(s, i)) : m), 0);
  /** The cook's meals: Rook gets hungry slower and his stamina comes back faster (one cook counts). */
  const refresh = () => {
    const c = best('cook');
    mods.set(
      'survivors:cook',
      c
        ? [
            { stat: 'food.drain', op: 'mul', value: 1 - (1 - rules.roles.cook.food) * c },
            { stat: 'stamina.regen', op: 'mul', value: 1 + (rules.roles.cook.stamina - 1) * c },
          ]
        : [],
    );
    sim.events.emit('progress/modifiers', {});
  };

  /** Food points out of the stash, any food, in slot order; whether it was all there. */
  const eat = (points: number) => {
    const stash = inventory.stash;
    if (!stash) return false;
    for (let k = 0; k < stash.slots.length && points > 0; k++) {
      const s = stash.slots[k];
      const food = s && content.items.has(s.item) ? (content.items.get(s.item).use?.food ?? 0) : 0;
      if (!s || food <= 0) continue;
      while (s.count > 0 && points > 0) [s.count, points] = [s.count - 1, points - food];
      if (s.count <= 0) stash.slots[k] = null;
    }
    inventory.bump();
    return points <= 0;
  };
  const give = (item: string, count: number) => {
    const left = inventory.stash?.add(item, count, inventory.rules) ?? count;
    inventory.bump();
    return count - left;
  };

  const jobs: Record<Role, (k: number) => number> = {
    mechanic: (k) => {
      let back = 0;
      W.hp.forEach((hp, i) => {
        const lost = (dusk[i] ?? hp) - hp;
        if (!W.exists[i] || !W.active[i] || W.station[i] || lost <= 0) return;
        const add = Math.min(W.max[i]! - hp, lost * rules.roles.mechanic.share * k);
        W.hp[i] = hp + add;
        back += add;
      });
      if (back > 0) sim.events.emit('base/changed', { wall: -1, what: 'repaired' });
      return Math.round(back);
    },
    medic: (k) => {
      const e = d.player.eid;
      const hp = combat.Health;
      const before = hp.hp[e]!;
      if (!combat.isDead(e)) hp.hp[e] = Math.min(hp.max[e]!, before + rules.roles.medic.heal * k);
      if (k >= 1) sim.commands.push('survival/cure', {});
      for (const s of people) if (s.injured > 0) s.injured = k >= 1 ? 0 : s.injured - 1;
      return Math.round(hp.hp[e]! - before);
    },
    cook: () => 0,
    guard: () => [shots, (shots = 0)][0]!,
    scavenger: (k) => {
      const table = content.loot.get(rules.roles.scavenger.loot);
      return rollLoot(table, rng, k).reduce((n, f) => n + give(f.item, f.count), 0);
    },
    farmer: (k) => {
      sim.commands.push('farming/tend', { water: rules.roles.farmer.water * k });
      return W.exists.filter(
        (x, i) => x && W.active[i] && content.structures.has(W.structure[i]!) && content.structures.get(W.structure[i]!).kind === 'bed',
      ).length;
    },
    fisher: (k) => give(rules.roles.fisher.item, Math.max(1, Math.round(rules.roles.fisher.count * k))),
  };

  sim.events.on('time/phase', (p) => {
    if (p.phase === 'dusk') dusk = W.hp.slice();
  });
  sim.events.on('night/dawn', () => {
    if (!people.length) return;
    const meal = rules.upkeep * (1 - (1 - rules.roles.cook.food) * best('cook'));
    const hungry = people.map((s) => !(s.fed = eat(meal)));
    const lines = people.map((s, i): DawnLine => {
      const k = d.effectOf(s, i);
      return { name: s.name, role: s.role, effect: k, amount: jobs[s.role](k), hungry: hungry[i]! };
    });
    for (const s of people) if (s.injured > 0 && s.role !== 'medic') s.injured = Math.max(0, s.injured - 1 - (levelOf(sim)?.mend() ?? 0));
    dusk = [];
    refresh();
    d.bump();
    sim.events.emit('survivors/dawn', { lines });
  });

  /** The guard on watch: a shot at the nearest zombie in range every few seconds. */
  const night = (ctx: SimContext, phase: DayPhase) => {
    const g = people.findIndex((s) => s.role === 'guard' && s.injured === 0);
    const guard = people[g];
    if (!guard || phase !== 'night') return void (shot = 0);
    shot += ctx.dt;
    const R = rules.roles.guard;
    if (shot < R.every) return;
    shot = 0;
    const z = peekZombies(sim);
    if (!z) return;
    let target = -1,
      dist = Infinity;
    const T = sim.c.Transform;
    const range = R.range * (levelOf(sim)?.guardReach() ?? 1); // B51: posted up a watchtower
    for (const o of combat.grid.query(guard.x, guard.z, range)) {
      if (combat.isDead(o) || !hasComponent(sim.world, o, z.Zombie)) continue;
      const dd = Math.hypot(T.x[o]! - guard.x, T.z[o]! - guard.z);
      if (dd <= range && dd < dist) [target, dist] = [o, dd];
    }
    if (target < 0) return;
    combat.hurt(ctx, target, R.damage * d.effectOf(guard, g));
    shots++;
  };

  return { refresh, night };
}
