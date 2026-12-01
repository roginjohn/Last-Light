import * as v from 'valibot';
import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import { getNoise } from '../ai/senses';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { runOf } from '../run';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { setCampaign } from './hook';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): that mast is repaired now, for nothing. */
    'campaign/debugMast': { id: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'campaign/mast': { id: string; name: string; repaired: number; needed: number };
    /** Enough masts are up: the rescue is coming after the Final Night (night `final`). */
    'campaign/called': { final: number };
    /** Dawn after the Final Night: the helicopter is at home, waiting for Rook. */
    'campaign/arrived': Record<string, never>;
    'campaign/rescued': { nights: number; masts: number };
    /** Permadeath: Rook went down; the run is over. */
    'campaign/lost': { nights: number; masts: number };
  }
}

type CampaignState = 'playing' | 'waiting' | 'won' | 'lost';
type Mast = { id: string; name: string; x: number; z: number };

export interface Campaign {
  masts(): readonly (Mast & { repaired: boolean })[];
  repaired(): number;
  /** Masts this run needs before the rescue is called (Endless: none, ever). */
  needed(): number;
  /** The rescue signal, 0..1 (Endless: always 0). */
  signal(): number;
  /** The mast within reach of (x, z), not yet repaired, or null; and why it can't be repaired now. */
  near(x: number, z: number): Mast | null;
  why(x: number, z: number): 'cost' | null;
  /** 0..1 of the hold while repairing. */
  progress(): number;
  final(): number | null;
  state(): CampaignState;
  version(): number;
}

/**
 * The campaign (B39, GAME_PLAN §3): Pinewood's five relay masts (one on the lighthouse isle) are
 * repaired with electronics, wire and a battery (hold E; it's loud). Each one opens a radio channel;
 * once the run's masts are up the rescue is called, `rescue.delay` nights out: that night is the
 * Final Night (a bigger horde, the boss). At the next dawn the helicopter is at home, and waits for
 * Rook to get there: rescued. Endless never calls it (nights survived is the score). With
 * permadeath, going down ends the run.
 */
export function registerCampaign(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Campaign | null {
  const rules = content.balance.campaign;
  if (!rules) return null;
  const map = content.maps.get(content.balance.world.map);
  const masts: Mast[] = map.landmarks.filter((l) => l.kind === 'mast').map((l) => ({ id: l.id, name: l.name, x: l.x, z: l.z }));
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const fixed = new Set<string>();
  let final: number | null = null,
    state: CampaignState = 'playing',
    held = 0,
    version = 0;
  const bump = () => version++;
  const run = () => runOf(sim);
  const needed = () => (run().mode === 'endless' ? 0 : run().mode === 'custom' ? Math.min(run().masts, masts.length) : masts.length);
  const nights = () => Math.max(0, (getClock(sim)?.day() ?? 1) - 1);

  const near = (x: number, z: number) => masts.find((m) => !fixed.has(m.id) && Math.hypot(x - m.x, z - m.z) <= rules.mast.reach) ?? null;
  const affordable = () => rules.mast.cost.every((c) => inventory.backpack.count(c.item) >= c.count);
  const why = (x: number, z: number) => (near(x, z) && !affordable() ? ('cost' as const) : null);
  base.claim((x, z) => !!near(x, z));

  /** A mast is up: its channel opens; with enough of them the rescue is called. */
  const repair = (ctx: SimContext, m: Mast) => {
    fixed.add(m.id);
    bump();
    ctx.events.emit('campaign/mast', { id: m.id, name: m.name, repaired: fixed.size, needed: needed() });
    if (final === null && needed() > 0 && fixed.size >= needed()) {
      final = (getClock(sim)?.day() ?? 1) + rules.rescue.delay;
      ctx.events.emit('campaign/called', { final });
    }
  };

  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const m = near(x, z);
    const s = player.Player.state[e];
    const busy = s === PlayerState.Dodge || s === PlayerState.Attack || s === PlayerState.Sprint || player.Player.seated[e];
    if (!m || busy || combat.isDead(e) || !player.Player.interact[e] || why(x, z) || base.repairable(x, z) >= 0) return void (held = 0);
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(m.x - x, m.z - z);
    if (held === 0) noise.emit(m.x, m.z, rules.mast.noise, sim.tick * ctx.dt, true); // the climb and the hammering carry
    held += ctx.dt;
    if (held < rules.mast.hold) return;
    held = 0;
    for (const c of rules.mast.cost) inventory.backpack.remove(c.item, c.count);
    inventory.bump();
    repair(ctx, m);
  };

  // The rescue: at dawn after the Final Night it's at home, and waits there for Rook.
  sim.events.on('time/phase', (ev) => {
    if (ev.phase !== 'dawn' || final === null || state !== 'playing' || ev.day < final) return;
    state = 'waiting';
    bump();
    sim.events.emit('campaign/arrived', {});
  });
  sim.events.on('player/down', () => {
    if (!run().permadeath || state === 'won' || state === 'lost') return;
    state = 'lost';
    bump();
    sim.events.emit('campaign/lost', { nights: nights(), masts: fixed.size });
  });
  const board = (ctx: SimContext) => {
    if (state !== 'waiting' || combat.isDead(e)) return;
    if (Math.hypot((T.x[e] ?? 0) - base.home.x, (T.z[e] ?? 0) - base.home.z) > content.balance.build.radius) return;
    state = 'won';
    bump();
    ctx.events.emit('campaign/rescued', { nights: nights(), masts: fixed.size });
  };

  sim.addSystem(
    'campaign',
    (ctx) => {
      for (const c of ctx.commands) {
        const m = c.type === 'campaign/debugMast' ? masts.find((x) => x.id === c.payload.id) : undefined;
        if (m && !fixed.has(m.id)) repair(ctx, m);
      }
      if (state === 'playing' || state === 'waiting') work(ctx);
      board(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'campaign',
    schema: v.object({
      masts: v.array(v.string()),
      final: v.nullable(v.number()),
      state: v.picklist(['playing', 'waiting', 'won', 'lost']),
    }),
    save: () => ({ masts: [...fixed], final, state }),
    load: (d) => {
      fixed.clear();
      for (const id of d.masts) if (masts.some((m) => m.id === id)) fixed.add(id);
      [final, state] = [d.final, d.state];
      bump();
    },
  });

  setCampaign(sim, {
    finalTonight: (n) => final !== null && n === final && state === 'playing',
    channels: () => fixed.size,
    rescueAfter: () => final,
    progress: () => ({ repaired: fixed.size, needed: needed() }),
  });
  return {
    masts: () => masts.map((m) => ({ ...m, repaired: fixed.has(m.id) })),
    repaired: () => fixed.size,
    needed,
    signal: () => (needed() ? Math.min(1, fixed.size / needed()) : 0),
    near,
    why,
    progress: () => Math.min(1, held / rules.mast.hold),
    final: () => final,
    state: () => state,
    version: () => version,
  };
}
