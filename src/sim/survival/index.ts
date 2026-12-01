import type { Content } from '../../content';
import * as v from 'valibot';
import { persist, S } from '../persist';
import { modifiersOf } from '../progression/modifiers';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

type NeedId = 'food' | 'water';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Hard-mode rules that can change mid-game (the infection setting). */
    'survival/rules': { infection: boolean };
    /** A medic's care (B40): an infection is cured. */
    'survival/cure': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A need crossed a threshold going down (warning, stamina stops, empty) or recovered above the warning. */
    'survival/need': { need: NeedId; level: 'ok' | 'warn' | 'stamina' | 'empty' };
    /** Rook ate, drank or used medicine. */
    'survival/used': { item: string };
    'survival/infected': Record<string, never>;
    'survival/cured': Record<string, never>;
  }
}

export interface Survival {
  /** Current value of a need (0..max). */
  need(n: NeedId): number;
  max(n: NeedId): number;
  /** Seconds until an infection starts hurting (0 = it is), or −1 when not infected. */
  infection(): number;
  /** Sets a need (tests, debug). */
  set(n: NeedId, value: number): void;
}

const LEVELS = ['ok', 'warn', 'stamina', 'empty'] as const;

/**
 * Survival meters (B16, GAME_PLAN §5): food and water drain over time (faster while active), with
 * graded consequences: a warning, then stamina stops regenerating, then slow health loss at empty.
 * Never an instant death: health drains slowly and every step is shown first. Fed, watered and
 * left alone a while, health regenerates. Eating, drinking and medicine come from `inventory/use`
 * (quickbar or inventory). Hard mode's infection: a zombie hit can infect; after a while it hurts
 * until antibiotics cure it. Going down resets nothing but lifts low needs to a floor.
 */
export function registerSurvival(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Survival {
  const rules = content.balance.survival;
  const combat = getCombat(sim, content);
  const mods = modifiersOf(sim); // Light eater, Camel, Field medic (B20)
  const rng = sim.rng.fork('survival');
  const e = player.eid;
  const value: Record<NeedId, number> = { food: rules.food.start, water: rules.water.start };
  const level: Record<NeedId, number> = { food: 0, water: 0 };
  let infectionOn = false,
    infected = -1,
    sinceHurt = Infinity;

  const levelOf = (n: NeedId) => {
    const share = value[n] / rules[n].max;
    return share <= 0 ? 3 : share < rules.staminaStopAt ? 2 : share < rules.warnAt ? 1 : 0;
  };
  const active = () => {
    const s = player.Player.state[e];
    return s === PlayerState.Sprint || s === PlayerState.Attack || s === PlayerState.Dodge || s === PlayerState.Repair;
  };

  // Eating, drinking, medicine: the inventory announces the use, survival consumes and applies it.
  sim.events.on('inventory/use', ({ item, from, slot }) => {
    const effect = content.items.has(item) ? content.items.get(item).use : undefined;
    if (!effect) return; // the inventory says it can't be used yet
    // One from the very stack that was used (the stash's, if it came from there).
    const c = from === 'stash' ? inventory.stash : inventory.backpack;
    const s = c?.slots[slot];
    if (!c || !s || s.item !== item) return;
    if (--s.count <= 0) c.slots[slot] = null;
    inventory.bump();
    if (effect.food) value.food = Math.min(rules.food.max, value.food + effect.food);
    if (effect.water) value.water = Math.min(rules.water.max, value.water + effect.water);
    if (effect.health)
      combat.Health.hp[e] = Math.min(combat.Health.max[e]!, combat.Health.hp[e]! + mods.apply('heal.amount', effect.health));
    if (effect.cures && infected >= 0) {
      infected = -1;
      sim.events.emit('survival/cured', {});
    }
    sim.events.emit('survival/used', { item });
  });
  // A zombie's blow resets the calm timer, and in Hard mode may infect.
  sim.events.on('combat/hit', (h) => {
    if (h.target !== e) return;
    sinceHurt = 0;
    if (infectionOn && infected < 0 && h.weapon.startsWith('claw:') && rng.next() < rules.infection.chance) {
      infected = rules.infection.time;
      sim.events.emit('survival/infected', {});
    }
  });
  sim.events.on('player/respawned', () => {
    for (const n of ['food', 'water'] as const) value[n] = Math.max(value[n], rules[n].max * rules.respawnFloor);
    infected = -1; // waking at home, the fever broke
    sinceHurt = Infinity;
  });

  // A fast-travel trip (B38) drains food and water as the walk would have.
  sim.events.on('outpost/travelled', (e) => {
    for (const n of ['food', 'water'] as const)
      value[n] = Math.max(
        0,
        value[n] - mods.apply(n === 'food' ? 'food.drain' : 'water.drain', rules[n].drain) * rules.activeDrain * e.seconds,
      );
  });

  const drain = (ctx: SimContext) => {
    const k = (active() ? rules.activeDrain : 1) * ctx.dt;
    let damage = 0;
    for (const n of ['food', 'water'] as const) {
      value[n] = Math.max(0, value[n] - mods.apply(n === 'food' ? 'food.drain' : 'water.drain', rules[n].drain) * k);
      const l = levelOf(n);
      if (l !== level[n]) {
        if (l > level[n] || l === 0) ctx.events.emit('survival/need', { need: n, level: LEVELS[l]! });
        level[n] = l;
      }
      if (l === 3) damage += rules[n].emptyDamage * ctx.dt;
    }
    return damage;
  };

  sim.addSystem(
    'survival/player',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'survival/rules') infectionOn = c.payload.infection;
        if (c.type === 'survival/cure' && infected >= 0) [infected] = [-1, ctx.events.emit('survival/cured', {})];
      }
      if (combat.isDead(e)) return;
      let damage = drain(ctx);
      sinceHurt += ctx.dt;
      if (infected > 0) infected = Math.max(0, infected - ctx.dt);
      if (infected === 0) damage += rules.infection.damage * ctx.dt;
      player.Player.regenScale[e] = Math.max(level.food, level.water) >= 2 ? 0 : 1;
      const fed = value.food >= rules.food.max * rules.regen.needs && value.water >= rules.water.max * rules.regen.needs;
      const hp = combat.Health;
      if (damage > 0) combat.hurt(ctx, e, damage);
      else if (fed && sinceHurt >= rules.regen.calm && infected < 0) hp.hp[e] = Math.min(hp.max[e]!, hp.hp[e]! + rules.regen.rate * ctx.dt);
    },
    MOVEMENT_ORDER - 3,
  );

  // Saves (B21): the two meters and an infection's countdown.
  persist(sim, {
    key: 'survival',
    schema: v.object({ food: S.num, water: S.num, infected: S.num }),
    save: () => ({ food: value.food, water: value.water, infected }),
    load: (d) => {
      value.food = Math.max(0, Math.min(rules.food.max, d.food));
      value.water = Math.max(0, Math.min(rules.water.max, d.water));
      infected = d.infected;
      for (const n of ['food', 'water'] as const) level[n] = levelOf(n);
    },
  });
  return {
    need: (n) => value[n],
    max: (n) => rules[n].max,
    infection: () => infected,
    set: (n, x) => void (value[n] = Math.max(0, Math.min(rules[n].max, x))),
  };
}
