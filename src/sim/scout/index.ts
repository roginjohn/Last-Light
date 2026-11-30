import { addComponent } from 'bitecs';
import * as v from 'valibot';
import type { Content } from '../../content';
import { getNoise } from '../ai/senses';
import { getBase } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import { getScavenge } from '../scavenge';
import { rollLoot, type Found } from '../scavenge/loot';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { peekZombies } from '../zombies';
import { scoutBrain, type ScoutAgent } from './brain';
import { createSteer } from './steer';
import { SCOUT_COMMANDS, type ScoutCommand, type ScoutMode } from './types';

export { SCOUT_COMMANDS, type ScoutCommand } from './types';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Tells Scout what to do (the command menu, G or the touch button). */
    'scout/command': { command: ScoutCommand };
    /** Debug (`?debug=1`, tests): Scout joins Rook now, beside him. */
    'scout/debugJoin': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'scout/joined': Record<string, never>;
    'scout/command': { command: ScoutCommand };
    /** He barked at (x, z) (guarding or luring): the renderer shows it. */
    'scout/bark': { x: number; z: number };
    /** On guard, zombies are coming at his wall: which side and how many. */
    'scout/warn': { side: 'north' | 'south' | 'east' | 'west'; count: number };
    /** A lure began with `count` zombies, or there was nothing to lure / fetch. */
    'scout/lure': { count: number };
    'scout/nothing': { what: 'lure' | 'fetch' };
    'scout/fetched': { items: Found[] };
    /** Badly hurt: he limps home (`hurt`), or he's whole again at dawn (`recovered`). */
    'scout/hurt': Record<string, never>;
    'scout/recovered': Record<string, never>;
    'scout/ate': { item: string };
    'scout/bond': { level: number; name: string };
  }
}

export interface Scout {
  /** His entity, or −1 before he's in the world (before his day). */
  eid(): number;
  found(): boolean;
  command(): ScoutCommand;
  mode(): ScoutMode;
  hp(): number;
  hunger(): number;
  limping(): boolean;
  bond(): { level: number; name: string; points: number; share: number };
  /** Lootable sites his nose marks now (indexes into scavenging's sites). */
  marks(): readonly number[];
  /** Seconds until lure or fetch can be used again (0 = ready). */
  cooldown(what: 'lure' | 'fetch'): number;
  /** Bumps when something the HUD shows changes. */
  version(): number;
}

/**
 * Scout the dog (B24, GAME_PLAN §8.6, mockup 17). He waits at `foundAt` from day `foundDay` and
 * joins Rook when Rook comes close. Commands: follow, stay, guard (the weakest wall at night, barking
 * when zombies come), lure (pulls 1–3 zombies away, barking, then comes back) and fetch (brings
 * something from the nearest site). His nose marks lootable sites nearby. Bond grows with time,
 * food and commands, and widens his nose and his lure. He eats from the stash at home when hungry.
 * Zombies close to him hurt him, but he **never dies**: badly hurt, he limps home and rests until
 * dawn, when he's whole again (his health never drops below 1).
 */
const scouts = new WeakMap<Simulation, Scout>();
/** The simulation's scout, if registered (the map shows it, B32). */
export function getScout(sim: Simulation): Scout | undefined {
  return scouts.get(sim);
}

export function registerScout(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Scout {
  const rules = content.balance.scout;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const rng = sim.rng.fork('scout');
  const { Transform: T, Velocity: V, Body, Visual } = sim.c;
  const a: ScoutAgent = {
    ctx: null as unknown as SimContext,
    eid: -1,
    found: false,
    command: 'follow',
    mode: 'wait',
    hp: rules.health.max,
    hunger: 100,
    bond: 0,
    limping: false,
    stay: { x: 0, z: 0 },
    lure: { phase: 'none', targets: [], until: 0, at: { x: 0, z: 0 }, nextBark: 0 },
    fetch: { phase: 'none', site: -1, carry: [] },
    ready: { lure: 0, fetch: 0 },
    guard: { nextWarn: 0, nextBark: 0 },
    idle: 0,
  };
  let marks: number[] = [];
  let nextSniff = 0,
    version = 0;
  let steer: ReturnType<typeof createSteer> | null = null;

  const level = () => {
    let l = 0;
    rules.bond.levels.forEach((at, i) => {
      if (a.bond >= at) l = i;
    });
    return l; // 0-based
  };
  /** A value from a [low, high] range by bond level. */
  const byBond = ([lo, hi]: readonly [number, number]) => lo + ((hi - lo) * level()) / Math.max(1, rules.bond.levels.length - 1);
  const addBond = (n: number) => {
    const before = level();
    a.bond += n;
    if (level() > before) sim.events.emit('scout/bond', { level: level() + 1, name: rules.bond.names[level()] ?? '' });
  };

  const spawn = (x: number, z: number) => {
    if (a.eid >= 0) return;
    const e = sim.spawn(x, 0, z, 0);
    addComponent(sim.world, e, V);
    addComponent(sim.world, e, Body);
    addComponent(sim.world, e, Visual);
    Body.radius[e] = rules.radius;
    Body.gates[e] = 1; // he slips through the gate with Rook
    Body.land[e] = 1; // he wades but doesn't swim (B26): he waits on the shore
    Visual.kind[e] = 'scout';
    a.eid = e;
    steer = createSteer(sim, e);
    version++;
  };
  const join = (ctx: SimContext) => {
    a.found = true;
    a.mode = 'idle';
    version++;
    ctx.events.emit('scout/joined', {});
  };

  const helpers = {
    rules,
    content,
    combat,
    player,
    rng,
    steer: () => steer!,
    zombies: () => peekZombies(sim),
    base: () => getBase(sim),
    scavenge: () => getScavenge(sim),
    phase: () => getClock(sim)?.phase() ?? 'day',
    lureCount: () => Math.round(byBond(rules.lure.count)),
    bark: (ctx: SimContext, radius: number) => {
      noise.emit(T.x[a.eid]!, T.z[a.eid]!, radius, ctx.tick * ctx.dt, false);
      ctx.events.emit('scout/bark', { x: T.x[a.eid]!, z: T.z[a.eid]! });
    },
    fetchRoll: () => rollLoot(content.loot.get(rules.fetch.loot), rng, 1),
    give: (items: Found[]) => {
      for (const f of items) {
        const left = inventory.give(f.item, f.count);
        if (left > 0) inventory.drop(T.x[player.eid]!, T.z[player.eid]!, [{ item: f.item, count: left }]);
      }
      inventory.bump();
    },
    bumped: () => version++,
  };
  const brain = scoutBrain(sim, a, helpers);

  /** Zombies close enough to snap at him hurt him; badly hurt, he limps home. Never below 1. */
  const hurt = (ctx: SimContext) => {
    const x = T.x[a.eid]!,
      z = T.z[a.eid]!;
    let near = 0;
    for (const o of combat.grid.query(x, z, 1.5)) {
      if (o === a.eid || o === player.eid || combat.isDead(o)) continue;
      if (Math.hypot(T.x[o]! - x, T.z[o]! - z) <= rules.radius + Body.radius[o]! + 0.35) near++;
    }
    if (near > 0) a.hp = Math.max(1, a.hp - near * rules.health.contactDps * ctx.dt);
    else if (!a.limping && a.hunger >= rules.hunger.hungryBelow) a.hp = Math.min(rules.health.max, a.hp + rules.health.regen * ctx.dt);
    if (!a.limping && a.hp <= rules.health.limpAt) {
      a.limping = true;
      brain.abort();
      version++;
      ctx.events.emit('scout/hurt', {});
    }
  };

  /** Hunger drains; at home and hungry, he eats the stash's plainest food. Bond grows with time together. */
  const needs = (ctx: SimContext) => {
    a.hunger = Math.max(0, a.hunger - rules.hunger.perSecond * ctx.dt);
    if (a.hunger >= rules.hunger.hungryBelow && !a.limping) addBond((rules.bond.perMinute / 60) * ctx.dt);
    const base = getBase(sim);
    if (!base || a.hunger >= rules.hunger.eatBelow || !inventory.stash) return;
    if (Math.hypot(T.x[a.eid]! - base.home.x, T.z[a.eid]! - base.home.z) > content.balance.inventory.stashReach + 2) return;
    const food = content.items.all
      .filter((i) => (i.use?.food ?? 0) > 0 && inventory.stash!.count(i.id) > 0)
      .sort((x, y) => (x.use?.food ?? 0) - (y.use?.food ?? 0))[0];
    if (!food) return;
    inventory.stash.remove(food.id, 1);
    inventory.bump();
    a.hunger = Math.min(100, a.hunger + (food.use?.food ?? 0));
    addBond(rules.bond.perFeed);
    a.mode = 'eat';
    version++;
    ctx.events.emit('scout/ate', { item: food.id });
  };

  /** His nose: sites not spent within range (by bond), every half second. */
  const sniff = (now: number) => {
    if (now < nextSniff) return;
    nextSniff = now + 0.5;
    const sc = getScavenge(sim);
    if (!sc) return;
    const r = byBond(rules.nose);
    const x = T.x[a.eid]!,
      z = T.z[a.eid]!;
    const next = sc.sites.flatMap((s, i) => (s.state !== 'spent' && Math.hypot(s.x - x, s.z - z) <= r ? [i] : []));
    if (next.join() !== marks.join()) {
      marks = next;
      version++;
    }
  };

  sim.events.on('time/phase', (e) => {
    if (e.phase === 'dawn' && a.limping) {
      a.limping = false;
      a.hp = rules.health.max;
      version++;
      sim.events.emit('scout/recovered', {});
    }
  });

  sim.addSystem(
    'scout',
    (ctx) => {
      a.ctx = ctx;
      const clock = getClock(sim);
      for (const c of ctx.commands) {
        if (c.type === 'scout/debugJoin') {
          spawn(T.x[player.eid]! + 1.5, T.z[player.eid]! + 1);
          if (!a.found) join(ctx);
        } else if (c.type === 'scout/command' && a.found && SCOUT_COMMANDS.includes(c.payload.command)) {
          brain.abort();
          a.command = c.payload.command;
          a.stay = { x: T.x[a.eid]!, z: T.z[a.eid]! };
          addBond(rules.bond.perCommand);
          version++;
          ctx.events.emit('scout/command', { command: a.command });
        }
      }
      if (a.eid < 0) {
        if (clock && clock.day() >= rules.foundDay) spawn(rules.foundAt.x, rules.foundAt.z);
        return;
      }
      const now = ctx.tick * ctx.dt;
      if (!a.found) {
        steer?.stop();
        a.mode = 'wait';
        const d = Math.hypot(T.x[player.eid]! - T.x[a.eid]!, T.z[player.eid]! - T.z[a.eid]!);
        if (d <= rules.joinReach && !combat.isDead(player.eid)) join(ctx);
        return;
      }
      hurt(ctx);
      needs(ctx);
      sniff(now);
      brain.tick(now);
    },
    MOVEMENT_ORDER - 6,
  );

  // Saves (B24): whether he's found, where he is, and his health, bond, hunger and command.
  persist(sim, {
    key: 'scout',
    schema: v.object({
      found: v.boolean(),
      x: S.num,
      z: S.num,
      hp: S.num,
      bond: S.num,
      hunger: S.num,
      limping: v.boolean(),
      command: v.picklist(SCOUT_COMMANDS),
      spawned: v.boolean(),
    }),
    save: () => ({
      found: a.found,
      x: a.eid >= 0 ? T.x[a.eid]! : rules.foundAt.x,
      z: a.eid >= 0 ? T.z[a.eid]! : rules.foundAt.z,
      hp: a.hp,
      bond: a.bond,
      hunger: a.hunger,
      limping: a.limping,
      command: a.command === 'lure' || a.command === 'fetch' ? 'follow' : a.command,
      spawned: a.eid >= 0,
    }),
    load: (s) => {
      if (s.spawned) {
        spawn(s.x, s.z);
        T.x[a.eid] = T.px[a.eid] = s.x;
        T.z[a.eid] = T.pz[a.eid] = s.z;
      }
      [a.found, a.hp, a.bond, a.hunger, a.limping, a.command] = [s.found, Math.max(1, s.hp), s.bond, s.hunger, s.limping, s.command];
      a.stay = { x: s.x, z: s.z };
      a.mode = a.found ? 'idle' : 'wait';
      version++;
    },
  });

  const handle: Scout = {
    eid: () => a.eid,
    found: () => a.found,
    command: () => a.command,
    mode: () => a.mode,
    hp: () => a.hp,
    hunger: () => a.hunger,
    limping: () => a.limping,
    bond: () => {
      const l = level();
      const from = rules.bond.levels[l] ?? 0,
        to = rules.bond.levels[l + 1];
      return { level: l + 1, name: rules.bond.names[l] ?? '', points: a.bond, share: to === undefined ? 1 : (a.bond - from) / (to - from) };
    },
    marks: () => marks,
    cooldown: (what) => Math.max(0, a.ready[what] - sim.tick * (a.ctx?.dt ?? 0.05)),
    version: () => version,
  };
  scouts.set(sim, handle);
  return handle;
}
