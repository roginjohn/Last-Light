import { hasComponent } from 'bitecs';
import type { Content } from '../../content';
import * as v from 'valibot';
import { persist, S } from '../persist';
import { getBase } from '../base';
import { blueprintsOf } from '../crafting/tech';
import { getNight } from '../director';
import type { Inventory } from '../inventory';
import type { PlayerHandle } from '../player';
import { rollLoot } from '../scavenge/loot';
import type { SimContext, Simulation } from '../simulation';
import { getZombies } from '../zombies';
import { modifiersOf } from './modifiers';

/** Why a perk can't be taken: points (none to spend), taken, tier (needs more perks in its tree first), unknown. */
type PerkRefusal = 'points' | 'taken' | 'tier' | 'unknown';

/** The dawn report (B20, mockup 11): how the night went and what it earned. */
export interface DawnReport {
  night: number;
  big: boolean;
  killed: number;
  sent: number;
  breaches: number;
  /** Walls and gates damaged (not at full health) and broken through at dawn. */
  damaged: number;
  breached: number;
  bells: number;
  /** The dawn bonus share (1 = full). */
  bonus: number;
  /** Where tonight's XP came from (kills, surviving, defense), after the dawn bonus. */
  xp: { label: 'kills' | 'survived' | 'defense'; xp: number }[];
  levelBefore: number;
  levelAfter: number;
  /** Blueprints learned since the last dawn (recipe ids). */
  blueprints: string[];
}

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): XP as if earned. */
    'progress/debugXp': { amount: number };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'progress/xp': { amount: number; source: XpSource };
    'progress/level': { level: number; points: number };
    'progress/perk': { perk: string };
    'progress/refused': { perk: string; reason: PerkRefusal };
    /** A blueprint was picked up and learned: its recipe can be crafted now. */
    'progress/blueprint': { recipe: string; item: string };
    'progress/dawn': DawnReport;
  }
}

/** Where XP came from (B53 adds the journal's completed sets). */
type XpSource = 'kill' | 'craft' | 'blueprint' | 'dawn' | 'journal';

export interface Progression {
  level(): number;
  /** XP into the current level, and what the next level needs. */
  xp(): number;
  need(): number;
  points(): number;
  has(perk: string): boolean;
  check(perk: string): PerkRefusal | null;
  /**
   * Spends a skill point on a perk. Called between ticks (the dawn report pauses the sim, and a
   * choice there must show at once): it changes nothing mid-step, so replays stay deterministic.
   */
  take(perk: string): void;
  /** The last dawn report (until the next day starts). */
  report(): DawnReport | null;
  version(): number;
  /** The perks taken (B52: they carry to new games). */
  perks(): string[];
  /**
   * Gives perks carried over from earlier games (B52), free: no points, no tier order (they were
   * earned). Unknown and already-held perks are skipped. Returns how many were added. Before the
   * first tick of a new game.
   */
  grant(perks: readonly string[]): number;
  /** XP earned elsewhere (B53: a completed journal set), inside a tick. */
  earn(amount: number, source: XpSource): void;
}

const handles = new WeakMap<Simulation, Progression>();
/** This simulation's progression, once registered. */
export const progressionOf = (sim: Simulation): Progression | undefined => handles.get(sim);

/**
 * Progression (B20, GAME_PLAN §10, ADR 0023): XP from kills (more in a wave called by the bell),
 * crafting, blueprints and the dawn (surviving, the night's number and the defense rating, times
 * the dawn bonus); levels give skill points; perks in four trees change stats through the
 * modifiers. Blueprints are learned the moment one is picked up. A kill also leaves the zombie's
 * drop on the ground (its loot table, B04's content, rolled at last). At dawn the night is reported.
 */
export function registerProgression(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Progression {
  const rules = content.balance.progression;
  const mods = modifiersOf(sim);
  const zombies = getZombies(sim, content);
  const known = blueprintsOf(sim);
  const perks = new Set<string>();
  let level = 1,
    xp = 0,
    points = 0,
    version = 0,
    nightKills = 0,
    seenInventory = -1;
  let report: DawnReport | null = null;
  let learned: string[] = [];

  const need = () => Math.round(rules.levels.first * rules.levels.growth ** (level - 1));
  const gain = (amount: number, source: XpSource) => {
    if (amount <= 0) return;
    xp += amount;
    version++;
    sim.events.emit('progress/xp', { amount, source });
    while (level < rules.levels.max && xp >= need()) {
      xp -= need();
      level++;
      points += rules.points;
      sim.events.emit('progress/level', { level, points });
    }
    if (level >= rules.levels.max) xp = Math.min(xp, need());
  };

  // Zombie deaths, however they happen: every death rolls the zombie's drop (the economy doesn't
  // care who landed the blow); XP goes to Rook's own kills in full (more in a wave the bell called
  // early) and to his traps' kills at `trapKillShare` (he built and paid for them; B23).
  sim.events.on('combat/death', (d) => {
    if (!hasComponent(sim.world, d.target, zombies.Zombie)) return; // only zombies drop and give XP
    const def = content.zombies.all[zombies.Zombie.type[d.target] ?? -1];
    if (!def) return;
    const table = content.loot.get(def.loot);
    if (sim.rng.next() < (table.chance ?? 1)) inventory.drop(d.x, d.z, rollLoot(table, sim.rng));
    const share = d.cause === 'hit' ? (d.attacker === player.eid ? 1 : 0) : d.cause === 'trap' ? rules.trapKillShare : 0;
    if (share <= 0) return;
    const night = getNight(sim);
    const bell = night?.bellWave() ? 1 + content.balance.director.bell.xpBonus : 1;
    const amount = Math.round(def.xp * bell * share);
    if (amount <= 0) return;
    if (night && night.phase() !== 'waiting') nightKills += amount;
    gain(amount, 'kill');
  });
  sim.events.on('craft/done', (e) => gain(rules.craft * e.count, 'craft'));

  sim.events.on('night/dawn', (e) => {
    const base = getBase(sim);
    const W = base?.walls;
    const defenses = W ? W.exists.flatMap((x, i) => (x && !W.station[i] ? [i] : [])) : [];
    const before = level;
    const survived = Math.round((rules.dawn.survive + rules.dawn.perNight * e.night) * e.bonus);
    const defense = Math.round(((base?.rating() ?? 0) / 100) * rules.dawn.defensePer100 * e.bonus);
    gain(survived + defense, 'dawn');
    report = {
      night: e.night,
      big: e.big,
      killed: e.killed,
      sent: e.sent,
      breaches: e.breaches,
      damaged: W ? defenses.filter((i) => W.active[i] && W.hp[i]! < W.max[i]!).length : 0,
      breached: W ? defenses.filter((i) => !W.active[i]).length : 0,
      bells: e.bells,
      bonus: e.bonus,
      xp: [
        { label: 'kills', xp: nightKills },
        { label: 'survived', xp: survived },
        { label: 'defense', xp: defense },
      ],
      levelBefore: before,
      levelAfter: level,
      blueprints: learned,
    };
    nightKills = 0;
    learned = [];
    version++;
    sim.events.emit('progress/dawn', report);
  });
  sim.events.on('time/phase', (e) => {
    if (e.phase === 'day' && report) [report, version] = [null, version + 1];
  });

  const check = (id: string): PerkRefusal | null => {
    if (!content.skills.has(id)) return 'unknown';
    if (perks.has(id)) return 'taken';
    const p = content.skills.get(id);
    const inTree = [...perks].filter((k) => content.skills.get(k).tree === p.tree).length;
    if (inTree < p.tier - 1) return 'tier';
    return points > 0 ? null : 'points';
  };
  const take = (id: string) => {
    const why = check(id);
    if (why) return sim.events.emit('progress/refused', { perk: id, reason: why });
    perks.add(id);
    points--;
    mods.set(`perk:${id}`, content.skills.get(id).modifiers);
    version++;
    sim.events.emit('progress/perk', { perk: id });
    sim.events.emit('progress/modifiers', {});
  };

  /** A blueprint in the backpack is read on the spot: learned, then gone. */
  const readBlueprints = (ctx: SimContext) => {
    if (inventory.version() === seenInventory) return;
    seenInventory = inventory.version();
    inventory.backpack.slots.forEach((s, i) => {
      const recipe = s && content.items.has(s.item) ? content.items.get(s.item).blueprint : undefined;
      if (!s || !recipe) return;
      inventory.backpack.slots[i] = null;
      inventory.bump();
      if (known.has(recipe)) return;
      known.add(recipe);
      learned.push(recipe);
      ctx.events.emit('progress/blueprint', { recipe, item: s.item });
      gain(rules.blueprint, 'blueprint');
    });
  };

  sim.addSystem('progress/perks', (ctx) => {
    for (const c of ctx.commands) {
      if (c.type === 'progress/debugXp') gain(c.payload.amount, 'kill');
    }
    readBlueprints(ctx);
  });

  let foreignPerks: string[] = [];

  // Saves (B21): level, XP, points and the perks (their modifiers are rebuilt from them).
  persist(sim, {
    key: 'progression',
    schema: v.object({ level: v.pipe(v.number(), v.integer(), v.minValue(1)), xp: S.num, points: S.int, perks: v.array(v.string()) }),
    save: () => ({ level, xp, points, perks: [...perks, ...foreignPerks] }),
    load: (d) => {
      // Perks from a newer build (B62) are kept and written back; they give nothing here.
      foreignPerks = d.perks.filter((id) => !content.skills.has(id));
      [level, xp, points] = [Math.min(d.level, rules.levels.max), Math.max(0, d.xp), Math.max(0, d.points)];
      for (const id of perks) mods.remove(`perk:${id}`);
      perks.clear();
      for (const id of d.perks) {
        if (!content.skills.has(id)) continue;
        perks.add(id);
        mods.set(`perk:${id}`, content.skills.get(id).modifiers);
      }
      version++;
      sim.events.emit('progress/modifiers', {});
    },
  });

  const handle: Progression = {
    level: () => level,
    xp: () => xp,
    need,
    points: () => points,
    has: (id) => perks.has(id),
    check,
    take,
    report: () => report,
    version: () => version,
    perks: () => [...perks],
    grant: (ids) => {
      let n = 0;
      for (const id of ids) {
        if (!content.skills.has(id) || perks.has(id)) continue;
        perks.add(id);
        mods.set(`perk:${id}`, content.skills.get(id).modifiers);
        n++;
      }
      if (n) {
        version++;
        sim.events.emit('progress/modifiers', {});
      }
      return n;
    },
    earn: gain,
  };
  handles.set(sim, handle);
  return handle;
}
