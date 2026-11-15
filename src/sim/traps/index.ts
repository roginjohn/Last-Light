import * as v from 'valibot';
import type { Content } from '../../content';
import type { Structure } from '../../content/schemas';
import { addGroundField } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';

declare module '../../core/events' {
  interface GameEventMap {
    /** A spike strip or barbed wire hurt a zombie. */
    'traps/hit': { wall: number; eid: number; damage: number };
    /** A tripwire was crossed at (x, z): something is coming from there. */
    'traps/alarm': { wall: number; x: number; z: number };
    /** A trap spent its last use (it needs rearming). */
    'traps/spent': { wall: number };
    'traps/rearmed': { wall: number };
  }
}

export interface Traps {
  /** Uses left on a trap (0 = needs rearming). */
  uses(wall: number): number;
  /** Traps standing, and how many of them are armed. */
  count(): { total: number; armed: number };
  /** The spent trap Rook could rearm from (x, z) (in reach, materials on hand), or −1. */
  rearmableAt(x: number, z: number): number;
  /** The trap Rook would rearm now (interact), or −1; and the rearm's progress 0..1. */
  rearmTarget(): number;
  rearmProgress(): number;
  /** Bumps when a trap is spent or rearmed (views rebuild). */
  version(): number;
}

/**
 * Traps (B23, GAME_PLAN §8.1): pieces on the ground that only zombies set off. A spike strip hurts
 * each zombie crossing it (once per crossing); barbed wire slows zombies inside it (a ground field
 * in the senses) and hurts them while they wade; a tripwire sounds an alarm. Each zombie that sets one
 * off spends a use; at none left it's disarmed until Rook holds interact beside it with the rearm
 * materials (backpack, then stash).
 */
export function registerTraps(sim: Simulation, content: Content, base: BaseHandle, inventory: Inventory, player: PlayerHandle): Traps {
  const rules = content.balance.power;
  const W = base.walls;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V, Body } = sim.c;
  const uses = new Map<number, number>();
  /** Per trap: zombies inside it now, and when the spikes last bit each one. */
  const inside = new Map<number, Set<number>>();
  const bitAt = new Map<string, number>();
  let version = 0,
    rearming = -1,
    held = 0;

  const trapOf = (i: number): Structure['trap'] | undefined =>
    W.exists[i] && W.active[i] && content.structures.has(W.structure[i]!) ? content.structures.get(W.structure[i]!).trap : undefined;
  const traps = () => {
    const out: number[] = [];
    for (let i = 0; i < W.box.length; i++) if (trapOf(i)) out.push(i);
    return out;
  };
  const usesOf = (i: number) => {
    let u = uses.get(i);
    if (u === undefined) uses.set(i, (u = trapOf(i)?.uses ?? 0)); // built armed
    return u;
  };
  /** Whether a body at (x, z) with radius r touches trap i's footprint. */
  const touches = (i: number, x: number, z: number, r: number) => {
    const b = W.box[i]!;
    const c = Math.cos(b.rot),
      s = Math.sin(b.rot);
    const dx = x - b.x,
      dz = z - b.z;
    return Math.abs(c * dx - s * dz) <= b.hw + r && Math.abs(s * dx + c * dz) <= b.hd + r;
  };

  const spend = (ctx: SimContext, i: number) => {
    const u = Math.max(0, usesOf(i) - 1);
    uses.set(i, u);
    if (u === 0) {
      version++;
      ctx.events.emit('traps/spent', { wall: i });
    }
  };

  /** A zombie stepping in: spikes bite (not twice within the cooldown), wire costs a use, a tripwire rings. */
  const enter = (ctx: SimContext, i: number, t: NonNullable<Structure['trap']>, e: number, now: number) => {
    if (t.effect === 'alarm') {
      ctx.events.emit('traps/alarm', { wall: i, x: W.box[i]!.x, z: W.box[i]!.z });
      return spend(ctx, i);
    }
    if (t.effect === 'spike') {
      const key = `${i}:${e}`;
      if (now - (bitAt.get(key) ?? -Infinity) < rules.spikeCooldown) return;
      bitAt.set(key, now);
      combat.hurt(ctx, e, t.damage, 'trap');
      ctx.events.emit('traps/hit', { wall: i, eid: e, damage: t.damage });
    }
    spend(ctx, i);
  };

  /** Armed barbed wire this tick (the slow field reads it for every zombie). */
  let wires: number[] = [];
  const step = (ctx: SimContext) => {
    const now = ctx.tick * ctx.dt;
    const all = traps();
    wires = all.filter((i) => trapOf(i)!.effect === 'barbed' && usesOf(i) > 0);
    for (const i of all) {
      const t = trapOf(i)!;
      const was = inside.get(i) ?? new Set<number>();
      const is = new Set<number>();
      const b = W.box[i]!;
      if (usesOf(i) > 0)
        for (const e of combat.grid.query(b.x, b.z, b.hw + 1)) {
          if (e === player.eid || combat.isDead(e) || !touches(i, T.x[e]!, T.z[e]!, Body.radius[e]!)) continue;
          is.add(e);
          if (!was.has(e)) enter(ctx, i, t, e, now);
          if (t.effect === 'barbed' && t.damage > 0) combat.hurt(ctx, e, t.damage * ctx.dt, 'trap');
          if (usesOf(i) === 0) break;
        }
      inside.set(i, is);
    }
  };

  /** Barbed wire slows zombies in armed wire (read through the senses, like the flashlight). */
  addGroundField(sim, {
    lit: () => false,
    slow: (x, z) => {
      for (const i of wires) if (touches(i, x, z, 0.3)) return trapOf(i)?.slow ?? 1;
      return 1;
    },
  });

  const have = (item: string) => inventory.backpack.count(item) + (inventory.stashReachable() ? (inventory.stash?.count(item) ?? 0) : 0);
  /** The spent trap within reach of (x, z) that Rook can pay to rearm, or −1. */
  const rearmable = (x: number, z: number): number => {
    let best = -1,
      bestD = rules.reach;
    for (const i of traps()) {
      if (usesOf(i) > 0) continue;
      const d = Math.hypot(W.box[i]!.x - x, W.box[i]!.z - z) - W.box[i]!.hw / 2;
      if (d <= bestD && trapOf(i)!.rearm.every((c) => have(c.item) >= c.count)) [best, bestD] = [i, d];
    }
    return best;
  };
  base.claim((x, z) => rearmable(x, z) >= 0);

  const rearm = (ctx: SimContext) => {
    const e = player.eid;
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
    const free = !combat.isDead(e) && !busy && player.Player.interact[e] && base.repairable(T.x[e]!, T.z[e]!) < 0;
    const i = free ? rearmable(T.x[e]!, T.z[e]!) : -1;
    if (i !== rearming) held = 0;
    rearming = i;
    if (i < 0) return;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < rules.rearmTime) return;
    held = 0;
    const t = trapOf(i)!;
    for (const c of t.rearm) {
      const left = c.count - inventory.backpack.remove(c.item, c.count);
      if (left > 0) inventory.stash?.remove(c.item, left);
    }
    inventory.bump();
    uses.set(i, t.uses);
    version++;
    ctx.events.emit('traps/rearmed', { wall: i });
  };

  sim.addSystem(
    'traps',
    (ctx) => {
      rearm(ctx);
      step(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  base.addRating(() => traps().filter((i) => usesOf(i) > 0).length * rules.ratingPerTrap);

  // Saves (B23): uses left on each trap that has spent any.
  persist(sim, {
    key: 'traps',
    schema: v.array(v.object({ wall: S.int, uses: S.int })),
    save: () => [...uses].map(([wall, u]) => ({ wall, uses: u })),
    load: (list) => {
      uses.clear();
      for (const t of list) uses.set(t.wall, Math.max(0, t.uses));
      version++;
    },
  });

  return {
    uses: usesOf,
    count: () => {
      const all = traps();
      return { total: all.length, armed: all.filter((i) => usesOf(i) > 0).length };
    },
    rearmableAt: rearmable,
    rearmTarget: () => rearming,
    rearmProgress: () => (rearming >= 0 ? held / rules.rearmTime : 0),
    version: () => version,
  };
}
