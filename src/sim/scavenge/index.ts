import type { Content } from '../../content';
import * as v from 'valibot';
import { runOf } from '../run';
import { persist, S } from '../persist';
import type { Lootable } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import { getBase } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { PlayerState, ZIPLINE_SEAT, type PlayerHandle } from '../player';
import { claimHand } from '../player/held';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { rollLoot, type Found } from './loot';
import { modifiersOf } from '../progression/modifiers';
import { dangerAt, siteSlots, worldSites } from '../../world';

declare module '../../core/events' {
  interface GameEventMap {
    /** Rook took `got` from a container or gathered it from a node; `left` items didn't fit (containers keep them). */
    'scavenge/looted': { site: number; got: Found[]; left: number };
    /** A container was emptied or a node is spent (the renderer swaps a tree for a stump). */
    'scavenge/spent': { site: number };
    /** A container restocked or a node grew back. */
    'scavenge/restocked': { site: number };
  }
}

type SiteState = 'ready' | 'open' | 'spent';

/** One changed site in a save (B22): its index among its tile's sites, and its state. */
const SiteDelta = v.object({
  i: S.int,
  state: v.picklist(['ready', 'open', 'spent']),
  opened: v.boolean(),
  contents: v.array(v.object({ item: v.string(), count: S.int })),
  uses: S.int,
  readyAt: S.num,
});
/** Why the target can't be worked: Rook lacks its tool, or the backpack can't take anything it gives. */
type Blocked = 'tool' | 'full' | null;

interface SiteView {
  kind: Lootable;
  x: number;
  z: number;
  model: string | undefined;
  scale: number;
  state: SiteState;
}

export interface Scavenge {
  readonly sites: readonly SiteView[];
  /** The lootable Rook would act on now, or −1. */
  target(): number;
  /** 0..1 progress of the current hold. */
  progress(): number;
  /** Why the target can't be worked now (null = it can). */
  blocked(): Blocked;
  /** Bumps whenever a site's state changes (the renderer rebuilds then). */
  version(): number;
}

interface SiteData extends SiteView {
  fixed: Found[];
  opened: boolean;
  contents: Found[];
  uses: number;
  readyAt: number;
  /** 0..1: 1 everywhere except near home (GAME_PLAN §9: scarcity pushes you outward). */
  amount: number;
}

const handles = new WeakMap<Simulation, Scavenge>();
/** The simulation's scavenging, if registered (Scout's nose and fetch read the sites, B24). */
export function getScavenge(sim: Simulation): Scavenge | undefined {
  return handles.get(sim);
}

/**
 * Scavenging (B14, GAME_PLAN §9): containers and gather nodes from `content/sites/`. Rook holds
 * interact at the nearest one within reach: containers open once and give what fits (the rest
 * waits), nodes give one roll per completed hold until spent. Each needs its tool (carried
 * anywhere); working makes noise zombies hear. Emptied containers restock and spent nodes grow back
 * after a while. A damaged wall in reach takes the key first (repair, B10).
 */
export function registerScavenge(sim: Simulation, content: Content, player: PlayerHandle, inventory: Inventory): Scavenge {
  const rules = content.balance.scavenge;
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const mods = modifiersOf(sim);
  const rng = sim.rng.fork('scavenge');
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const home = player.home;
  const map = content.maps.get(content.balance.world.map);
  const sites: SiteData[] = worldSites(content).map((l) => {
    const kind = content.lootables.get(l.kind);
    const nearHome = Math.hypot(l.x - home.x, l.z - home.z) <= rules.nearHome.radius;
    // Scarcity pushes you outward: little near home, more and better the further out (danger rings, B31).
    return {
      kind,
      x: l.x,
      z: l.z,
      model: l.model,
      scale: l.scale ?? 1,
      state: 'ready',
      fixed: l.fixed.map((f) => ({ ...f })),
      opened: false,
      contents: [],
      uses: kind.uses ?? 1,
      readyAt: 0,
      amount: nearHome ? rules.nearHome.amount : dangerAt(map, home, l.x, l.z).loot,
    };
  });
  let target = -1,
    holding = -1,
    held = 0,
    nextNoise = 0,
    blocked: Blocked = null,
    version = 0;

  const changed = (i: number, state: SiteState) => {
    sites[i]!.state = state;
    version++;
  };
  /** Whether the backpack can take any of what a site could give. */
  const room = (s: SiteData): boolean => {
    const items = s.state === 'open' ? s.contents.map((c) => c.item) : content.loot.get(s.kind.loot).entries.map((x) => x.item);
    return [...items, ...s.fixed.map((f) => f.item)].some((id) => inventory.backpack.room(id, inventory.rules) > 0);
  };
  const nearest = (): number => {
    let best = -1,
      bestD = rules.reach;
    sites.forEach((s, i) => {
      if (s.state === 'spent') return;
      const d = Math.hypot(T.x[e]! - s.x, T.z[e]! - s.z);
      if (d <= bestD) [best, bestD] = [i, d];
    });
    return best;
  };
  const give = (list: Found[]): { got: Found[]; left: Found[] } => {
    const got: Found[] = [],
      left: Found[] = [];
    for (const f of list) {
      const rest = inventory.give(f.item, f.count);
      if (rest < f.count) got.push({ item: f.item, count: f.count - rest });
      if (rest > 0) left.push({ item: f.item, count: rest });
    }
    return { got, left };
  };
  const complete = (ctx: SimContext, i: number) => {
    const s = sites[i]!;
    const now = sim.tick * ctx.dt;
    if (s.kind.type === 'container') {
      if (s.state === 'ready') {
        s.contents = [...(s.opened ? [] : s.fixed), ...rollLoot(content.loot.get(s.kind.loot), rng, s.amount * runOf(sim).loot)];
        s.opened = true;
        changed(i, 'open');
      }
      const { got, left } = give(s.contents);
      s.contents = left;
      ctx.events.emit('scavenge/looted', { site: i, got, left: left.reduce((n, f) => n + f.count, 0) });
      if (left.length === 0) spend(ctx, i, now);
    } else {
      const { got } = give(rollLoot(content.loot.get(s.kind.loot), rng, s.amount * runOf(sim).loot)); // what doesn't fit is left on the ground
      ctx.events.emit('scavenge/looted', { site: i, got, left: 0 });
      if (--s.uses <= 0) spend(ctx, i, now);
    }
  };
  const spend = (ctx: SimContext, i: number, now: number) => {
    const s = sites[i]!;
    s.readyAt = now + s.kind.restock;
    changed(i, 'spent');
    ctx.events.emit('scavenge/spent', { site: i });
  };
  const restock = (ctx: SimContext, now: number) =>
    sites.forEach((s, i) => {
      if (s.state !== 'spent' || now < s.readyAt) return;
      s.contents = [];
      s.uses = s.kind.uses ?? 1;
      changed(i, 'ready');
      ctx.events.emit('scavenge/restocked', { site: i });
    });
  /** Seconds to open or gather (perks shorten it, B20); an open container hands over what's left quickly. */
  const holdTime = (s: { state: string; kind: { hold: number } }) =>
    mods.apply('loot.time', s.state === 'open' ? Math.min(0.4, s.kind.hold) : s.kind.hold);
  /** Holding interact at the target: progress, noise, and a completed open or gather. */
  const work = (ctx: SimContext, now: number) => {
    const s = sites[target]!;
    // Rook stops, faces it and works (the same busy animation as repairing a wall).
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(s.x - T.x[e]!, s.z - T.z[e]!);
    if (holding !== target) [holding, held, nextNoise] = [target, 0, now];
    held += ctx.dt;
    if (now >= nextNoise) {
      noise.emit(s.x, s.z, mods.apply('loot.noise', s.kind.noise), now, true);
      nextNoise = now + rules.noiseEvery;
    }
    // An open container hands over what's left quickly; everything else takes the full hold.
    if (held >= holdTime(s)) {
      complete(ctx, target);
      held = 0;
    }
  };

  /** Mid-dodge, attack or sprint: hands too busy to search. */
  const busy = () => {
    const state = player.Player.state[e];
    return state === PlayerState.Dodge || state === PlayerState.Attack || state === PlayerState.Sprint;
  };

  // After the base (which repairs walls with the same key), before movement.
  sim.addSystem(
    'scavenge/player',
    (ctx) => {
      const now = sim.tick * ctx.dt;
      restock(ctx, now);
      const claimed = getBase(sim)?.claimed(T.x[e]!, T.z[e]!) ?? false; // a repair, refuel or rearm comes first
      // Nothing to search from a seat or a zipline (B52), and nothing offered on the way past.
      target = combat.isDead(e) || claimed || player.Player.seated[e] === ZIPLINE_SEAT ? -1 : nearest();
      const s = sites[target];
      blocked = !s ? null : s.kind.tool && !inventory.hasTool(s.kind.tool) ? 'tool' : room(s) ? null : 'full';
      if (s && !blocked && !busy() && player.Player.interact[e]) work(ctx, now);
      else [holding, held] = [-1, 0];
    },
    MOVEMENT_ORDER - 4,
  );

  // Saves (B21; tile deltas, B22): only sites that changed, by tile and index within the tile: their
  // state, what's left in them, uses and when they restock (sim time).
  const slots = siteSlots(content);
  const fresh = (x: SiteData) =>
    x.state === 'ready' && !x.opened && x.contents.length === 0 && x.uses === (x.kind.uses ?? 1) && x.readyAt === 0;
  // Items from a newer build (B62), by site: never lootable here, written back unchanged.
  const foreignLoot = new Map<number, Found[]>();
  persist(sim, {
    key: 'scavenge',
    schema: v.record(v.string(), v.array(SiteDelta)),
    save: () => {
      const out: Record<string, v.InferOutput<typeof SiteDelta>[]> = {};
      sites.forEach((x, n) => {
        if (fresh(x) && !foreignLoot.has(n)) return;
        const { tile, i } = slots[n]!;
        (out[tile] ??= []).push({
          i,
          state: x.state,
          opened: x.opened,
          contents: [...x.contents, ...(foreignLoot.get(n) ?? [])].map((c) => ({ ...c })),
          uses: x.uses,
          readyAt: x.readyAt,
        });
      });
      return out;
    },
    load: (tiles) => {
      foreignLoot.clear();
      sites.forEach((x, n) => {
        const { tile, i } = slots[n]!;
        const d = tiles[tile]?.find((e) => e.i === i);
        if (!d) return;
        [x.opened, x.uses, x.readyAt] = [d.opened, d.uses, d.readyAt];
        x.contents = d.contents.filter((c) => content.items.has(c.item)).map((c) => ({ ...c }));
        const theirs = d.contents.filter((c) => !content.items.has(c.item));
        if (theirs.length) foreignLoot.set(n, theirs);
        changed(n, d.state);
      });
    },
  });
  const handle: Scavenge = {
    sites,
    target: () => target,
    progress: () => (target >= 0 && holding === target ? Math.min(1, held / holdTime(sites[target]!)) : 0),
    blocked: () => blocked,
    version: () => version,
  };
  // While a search needs a tool (an axe on a tree, a pickaxe on rock), that tool is in his hand (B63).
  claimHand(sim, 70, () => {
    const s = holding >= 0 && holding === target && held > 0 ? sites[target] : undefined;
    const need = s?.kind.tool;
    if (!need) return null;
    const has = (id: string) => content.items.has(id) && content.items.get(id).tool === need;
    const hand = inventory.inHand();
    const item = has(hand) ? hand : [...inventory.equipment.slots, ...inventory.backpack.slots].find((x) => !!x && has(x.item))?.item;
    return item ? { kind: content.weapons.has(item) ? 'melee' : 'tool', item } : null;
  });
  handles.set(sim, handle);
  return handle;
}
