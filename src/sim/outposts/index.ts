import * as v from 'valibot';
import type { Content } from '../../content';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import { getNight } from '../director';
import { getGarage } from '../garage/handle';
import type { Inventory } from '../inventory';
import { Container } from '../inventory/containers';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { getClock } from '../time';
import { setOutposts, type OutpostDef, type OutpostRefusal, type Outposts } from './handle';

export type { OutpostDef, Outposts } from './handle';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Fast travel (B38, by day): from home or a claimed outpost to another ('home' or its id). */
    'outpost/travel': { to: string };
    /** Debug only (`?debug=1`, tests): that outpost is claimed now, for nothing. */
    'outpost/debugClaim': { id: string };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'outpost/claimed': { id: string; name: string };
    'outpost/slept': { id: string };
    /** A fast-travel trip: the clock moved on `seconds` (food and water drain as if walked). */
    'outpost/travelled': { to: string; name: string; seconds: number };
    'outpost/refused': { reason: OutpostRefusal };
  }
}

/**
 * Outposts and fast travel (B38, GAME_PLAN §8.4): small camps across the map. Hold E at one's camp
 * to claim it (it costs a few materials; the island one needs a boat). A claimed outpost has a bed
 * (hold E at dusk or night to sleep through to dawn: the home's siege is simulated meanwhile), its own
 * stash (the inventory's side pane while Rook is there) and room for a few walls (build mode). By day,
 * the map's fast travel takes Rook between home and his outposts; the clock moves on by the trip.
 * Outposts are undefended: nothing comes for them, but nothing guards Rook there either, awake.
 */
export function registerOutposts(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Outposts | null {
  const rules = content.balance.outposts;
  if (!rules) return null;
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const claimed = new Set<string>();
  const stashes = new Map<string, Container>();
  let held = 0,
    doing: 'claim' | 'sleep' | null = null,
    version = 0;
  const bump = () => version++;
  const byId = (id: string) => rules.spots.find((s) => s.id === id);
  const stashOf = (id: string) => {
    let c = stashes.get(id);
    if (!c) stashes.set(id, (c = new Container(`outpost-${id}`, rules.stash)));
    return c;
  };

  const near = (x: number, z: number) => rules.spots.find((s) => Math.hypot(x - s.x, z - s.z) <= rules.reach) ?? null;
  const areaAt = (x: number, z: number) =>
    rules.spots.find((s) => claimed.has(s.id) && Math.abs(x - s.x) <= rules.size / 2 && Math.abs(z - s.z) <= rules.size / 2) ?? null;
  const ownsBoat = () => {
    const g = getGarage(sim);
    return !!g?.vehicles().some((x) => !!g.defOf(x.vehicle)?.handling?.draft);
  };
  const affordable = () => rules.claim.cost.every((c) => inventory.backpack.count(c.item) >= c.count);
  const why = (x: number, z: number): OutpostRefusal | null => {
    const o = near(x, z);
    if (!o || claimed.has(o.id)) return null;
    if (o.boat && !ownsBoat()) return 'boat';
    return affordable() ? null : 'cost';
  };
  const night = () => {
    const p = getClock(sim)?.phase();
    return p === 'dusk' || p === 'night';
  };
  /** What E does at the camp near Rook now: claim it, sleep in its bed, or nothing. */
  const action = (x: number, z: number): 'claim' | 'sleep' | null => {
    const o = near(x, z);
    if (!o) return null;
    if (!claimed.has(o.id)) return why(x, z) ? null : 'claim';
    return night() ? 'sleep' : null;
  };
  base.claim((x, z) => !!near(x, z) && (!claimed.has(near(x, z)!.id) || night()));

  const claim = (ctx: SimContext, o: OutpostDef) => {
    for (const c of rules.claim.cost) inventory.backpack.remove(c.item, c.count);
    inventory.bump();
    claimed.add(o.id);
    stashOf(o.id);
    bump();
    ctx.events.emit('outpost/claimed', { id: o.id, name: o.name });
  };
  const sleep = (ctx: SimContext, o: OutpostDef) => {
    combat.Health.hp[e] = combat.Health.max[e]!; // a night's sleep
    if (getNight(sim)) sim.commands.push('night/sleep', {});
    else getClock(sim)?.jumpTo('dawn');
    ctx.events.emit('outpost/slept', { id: o.id });
  };

  /** Holding E at a camp: free hands, not fighting. */
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const state = player.Player.state[e];
    const busy = state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint || player.Player.seated[e];
    const what = !combat.isDead(e) && !busy && player.Player.interact[e] ? action(x, z) : null;
    if (what !== doing) [doing, held] = [what, 0];
    if (!what) return;
    const o = near(x, z)!;
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < (what === 'claim' ? rules.claim.hold : rules.sleep)) return;
    [doing, held] = [null, 0];
    if (what === 'claim') claim(ctx, o);
    else sleep(ctx, o);
  };

  // Fast travel.
  const homeNear = () => Math.hypot((T.x[e] ?? 0) - base.home.x, (T.z[e] ?? 0) - base.home.z) <= content.balance.build.radius;
  const node = () => (homeNear() ? 'home' : (areaAt(T.x[e] ?? 0, T.z[e] ?? 0)?.id ?? null));
  const where = (id: string) => (id === 'home' ? base.home : byId(id));
  const travelSeconds = (to: string) => {
    const from = node(),
      a = from ? where(from) : null,
      b = where(to);
    return a && b ? Math.hypot(a.x - b.x, a.z - b.z) / rules.travel.speed : Infinity;
  };
  const travelWhy = (to: string): OutpostRefusal | null => {
    const from = node();
    if (to !== 'home' && !claimed.has(to)) return 'unknown';
    if (!from) return 'away';
    if (from === to) return 'here';
    if (getClock(sim)?.phase() !== 'day') return 'night';
    if (player.Player.seated[e]) return 'seated';
    return travelSeconds(to) >= (getClock(sim)?.phaseLeft() ?? 0) ? 'late' : null;
  };
  const travel = (ctx: SimContext, to: string) => {
    const no = travelWhy(to);
    if (no) return ctx.events.emit('outpost/refused', { reason: no });
    const seconds = travelSeconds(to);
    const p = where(to)!;
    getClock(sim)?.skip(seconds);
    // Arrive beside the camp (home: at the door).
    T.x[e] = T.px[e] = p.x + (to === 'home' ? 0 : 1.5);
    T.z[e] = T.pz[e] = p.z;
    V.x[e] = V.z[e] = 0;
    ctx.events.emit('outpost/travelled', { to, name: to === 'home' ? 'home' : (byId(to)?.name ?? to), seconds });
  };

  sim.addSystem(
    'outposts',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'outpost/travel') travel(ctx, c.payload.to);
        const o = c.type === 'outpost/debugClaim' ? byId(c.payload.id) : undefined;
        if (o && !claimed.has(o.id)) {
          claimed.add(o.id);
          stashOf(o.id);
          bump();
          ctx.events.emit('outpost/claimed', { id: o.id, name: o.name });
        }
      }
      work(ctx);
      const here = areaAt(T.x[e] ?? 0, T.z[e] ?? 0);
      inventory.setSide('outpost', here ? { c: stashOf(here.id), name: here.name } : null);
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'outposts',
    schema: v.object({ claimed: v.array(v.string()), stashes: v.record(v.string(), v.array(S.slot)) }),
    save: () => ({
      claimed: [...claimed],
      stashes: Object.fromEntries([...stashes].map(([id, c]) => [id, c.slots.map((s) => (s ? { ...s } : null))])),
    }),
    load: (d) => {
      claimed.clear();
      stashes.clear();
      for (const id of d.claimed) if (byId(id)) claimed.add(id);
      for (const [id, list] of Object.entries(d.stashes)) {
        if (!byId(id)) continue;
        const c = stashOf(id);
        c.grow(list.length);
        list.forEach((s, i) => (c.slots[i] = s && content.items.has(s.item) ? { ...s } : null));
      }
      bump();
    },
  });

  const handle: Outposts = {
    list: () => rules.spots.map((def) => ({ def, claimed: claimed.has(def.id) })),
    claimed: (id) => claimed.has(id),
    areaAt,
    near,
    why,
    stash: (id) => (claimed.has(id) ? stashOf(id) : null),
    holding: () => (doing ? { what: doing, progress: Math.min(1, held / (doing === 'claim' ? rules.claim.hold : rules.sleep)) } : null),
    travelWhy,
    travelSeconds,
    node,
    version: () => version,
  };
  setOutposts(sim, handle);
  return handle;
}
