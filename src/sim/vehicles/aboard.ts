import { getNight } from '../director';
import { netHaul } from '../fishing/seat';
import type { Inventory } from '../inventory';
import type { Container } from '../inventory/containers';
import type { SimContext } from '../simulation';
import { getClock } from '../time';
import type { DriveWorld, Ride } from './world';
import { waterAt } from './boats';
import { wear } from './contact';
import { forwardSpeed } from './handling';

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook slept aboard (B49: the van's bunk, the trawler's) through to dawn. */
    'vehicle/slept': { uid: number };
    /** The trawler's net came up (B49) with `count` fish; `left` hauls remain today. */
    'vehicle/netted': { uid: number; count: number; left: number };
  }
}

/** What holding E does aboard (B49), and why the net can't be hauled now. */
export type AboardAction = 'sleep' | 'winch';
export type WinchRefusal = 'night' | 'moving' | 'shallow' | 'done' | 'worn';

/** Stopped, as far as sleeping and hauling go (m/s). */
const STILL = 0.6;

/**
 * Aboard a vehicle (B49, GAME_PLAN §13–14): a van or the trawler has a bunk, so stopped at dusk or
 * night, holding E sleeps through to dawn (the home's night is simulated, as at an outpost). The
 * trawler's net winch, stopped over deep water by day, hauls a net of fish into the hold (a few
 * hauls a day; each wears the winch). A tap of E still gets out where there's land.
 */
export function aboardOf(w: DriveWorld, inventory: Inventory, cargo: (uid: number) => Container | null) {
  const rules = w.content.balance.vehicles.aboard;
  let doing: AboardAction | null = null,
    held = 0;
  const phase = () => getClock(w.sim)?.phase() ?? 'day';
  const still = (r: Ride) => Math.abs(forwardSpeed(r.c)) < STILL;
  const winchSlot = (r: Ride) => r.def.slots.find((s) => s.kind === 'winch');
  const today = () => getClock(w.sim)?.day() ?? 0;
  const haulsLeft = (r: Ride) => {
    const daily = rules?.winch.daily ?? 0;
    return r.veh.hauls?.day === today() ? Math.max(0, daily - r.veh.hauls.n) : daily;
  };

  /** Why the net can't come up now, or null; undefined when this vehicle has no winch fitted. */
  const winchWhy = (r: Ride): WinchRefusal | null | undefined => {
    const slot = winchSlot(r);
    if (!rules || !slot || !r.veh.parts[slot.id] || !((w.statsOf(r.c.uid)?.haul ?? 0) > 0)) return undefined;
    if ((r.veh.parts[slot.id]?.durability ?? 0) <= 0) return 'worn';
    if (phase() === 'night' || phase() === 'dusk') return 'night';
    if (!still(r)) return 'moving';
    if (waterAt(w, r.c.x, r.c.z).depth < rules.winch.depth) return 'shallow';
    return haulsLeft(r) > 0 ? null : 'done';
  };
  const canSleep = (r: Ride) => !!rules && !!r.h.bed && (phase() === 'dusk' || phase() === 'night') && still(r);
  const action = (r: Ride): AboardAction | null => (canSleep(r) ? 'sleep' : winchWhy(r) === null ? 'winch' : null);
  const need = (what: AboardAction) => (what === 'sleep' ? (rules?.sleep ?? 2) : (rules?.winch.hold ?? 6));

  const sleep = (ctx: SimContext, r: Ride, eid: number) => {
    w.combat.Health.hp[eid] = w.combat.Health.max[eid] ?? 100;
    if (getNight(w.sim)) w.sim.commands.push('night/sleep', {});
    else getClock(w.sim)?.jumpTo('dawn');
    ctx.events.emit('vehicle/slept', { uid: r.c.uid });
  };
  const haul = (ctx: SimContext, r: Ride) => {
    const stats = w.statsOf(r.c.uid);
    const slot = winchSlot(r);
    if (!rules || !stats || !slot) return;
    const n = Math.max(1, stats.haul + w.sim.rng.int(-2, 1));
    const caught = netHaul(w.sim)?.(ctx, n, r.c.x, r.c.z) ?? [];
    const hold = cargo(r.c.uid);
    let count = 0;
    for (const f of caught) {
      // Into the hold, then the backpack; what neither takes goes back over the side.
      const left = hold ? hold.add(f.item, f.count, inventory.rules) : f.count;
      if (left > 0) inventory.give(f.item, left);
      count += f.count;
    }
    inventory.bump();
    const day = today();
    r.veh.hauls = { day, n: (r.veh.hauls?.day === day ? r.veh.hauls.n : 0) + 1 };
    if (wear(r.veh, r.def, slot.id, rules.winch.wear)) w.broke(ctx, r.veh, slot.id);
    w.bump();
    ctx.events.emit('vehicle/netted', { uid: r.c.uid, count, left: haulsLeft(r) });
  };

  return {
    action,
    winchWhy,
    haulsLeft,
    /** Holding E aboard: counts up to the action and does it; letting go resets. */
    step(ctx: SimContext, r: Ride, on: boolean, eid: number): void {
      const what = on ? action(r) : null;
      if (what !== doing) [doing, held] = [what, 0];
      if (!what) return;
      held += ctx.dt;
      if (held < need(what)) return;
      [doing, held] = [null, 0];
      if (what === 'sleep') sleep(ctx, r, eid);
      else haul(ctx, r);
    },
    progress: () => (doing ? { what: doing, progress: Math.min(1, held / need(doing)) } : null),
    reset: () => void ([doing, held] = [null, 0]),
  };
}
export type Aboard = ReturnType<typeof aboardOf>;
