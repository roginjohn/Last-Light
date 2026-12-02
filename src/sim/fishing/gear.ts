import type { Content } from '../../content';
import type { Rng } from '../../core/rng';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import type { SimContext, Simulation } from '../simulation';
import { getClock } from '../time';
import { gearCatch, type Species, type Water } from './line';

declare module '../../core/events' {
  interface GameEventMap {
    /** A fish trap (B43): set in the water, emptied, taken back up, or refused (no water here, or too many). */
    'fishing/trap': { what: 'set' | 'emptied' | 'taken' | 'refused'; count: number };
    /** The cast net came up (B43) with this many fish; or couldn't be thrown here. */
    'fishing/net': { count: number; refused: boolean };
    /** A spear strike in the shallows (B43): a fish, or a miss. */
    'fishing/speared': { hit: boolean };
  }
}

type Rules = Content['balance']['fishing'];

export interface Trap {
  x: number;
  z: number;
  water: Water;
  /** Species caught and waiting. */
  catch: string[];
}

interface Deps {
  sim: Simulation;
  rules: Rules;
  rng: Rng;
  inventory: Inventory;
  player: PlayerHandle;
  /** Banks a catch: the fish into the pack (or at his feet), the log, the event. */
  bank(ctx: SimContext | null, s: Species): void;
  /** Water of at least `depth` within `reach` of (x, z): the nearest point and its body, or null. */
  waterNear(x: number, z: number, reach: number, depth: number): { x: number; z: number; water: Water } | null;
}

/**
 * The rest of the fishing gear (B43, GAME_PLAN §12):
 * - **traps:** used from the inventory at the shore, a trap sits in the water and fills a little each
 *   dawn; E beside it empties it (or, empty, takes it back up);
 * - **the cast net:** used from the inventory on a pier or from a boat: a short haul brings up a few small fish;
 * - **the spear:** standing in the shallows with one, holding E strikes (silently).
 */
export function fishingGear(d: Deps) {
  const { sim, rules, rng, inventory, player } = d;
  const T = sim.c.Transform;
  const e = player.eid;
  const traps: Trap[] = [];
  const gearOf = new Map<string, 'trap' | 'net'>();
  const trapItem = () => [...gearOf].find(([, k]) => k === 'trap')?.[0] ?? '';
  let net: { left: number; water: Water; x: number; z: number } | null = null,
    spearHeld = 0,
    version = 0;
  const night = () => getClock(sim)?.phase() === 'night';
  const here = () => ({ x: T.x[e] ?? 0, z: T.z[e] ?? 0 });

  const trapNear = (x: number, z: number) => traps.findIndex((t) => Math.hypot(t.x - x, t.z - z) <= rules.trap.reach);
  const wading = (x: number, z: number) => {
    const w = sim.water;
    const depth = w?.depth(x, z) ?? 0;
    return !!w && depth >= rules.spear.minDepth && depth < w.swim;
  };
  const spearReady = (x: number, z: number) => inventory.hasTool('spear') && wading(x, z);

  // Gear used from the inventory: a trap is set, the net is thrown.
  sim.events.on('inventory/use', ({ item, from, slot }) => {
    const kind = gearOf.get(item);
    if (!kind) return;
    const c = from === 'stash' ? inventory.stash : inventory.backpack;
    if (kind === 'trap') setTrap(c, slot, item);
    else throwNet();
  });

  const setTrap = (c: Inventory['backpack'] | null, slot: number, item: string) => {
    const { x, z } = here();
    const spot = traps.length < rules.trap.max ? d.waterNear(x, z, rules.trap.reach, rules.trap.minDepth) : null;
    const s = c?.slots[slot];
    if (!spot || !c || !s || s.item !== item) return void sim.events.emit('fishing/trap', { what: 'refused', count: traps.length });
    if (--s.count <= 0) c.slots[slot] = null;
    inventory.bump();
    traps.push({ x: spot.x, z: spot.z, water: spot.water, catch: [] });
    version++;
    sim.events.emit('fishing/trap', { what: 'set', count: traps.length });
  };
  const throwNet = () => {
    const { x, z } = here();
    const afloat = player.Player.seated[e] === 1 || !!sim.water?.pier(x, z);
    const spot = afloat && !net ? d.waterNear(x, z, 4, rules.net.minDepth) : null;
    if (!spot) return void sim.events.emit('fishing/net', { count: 0, refused: true });
    net = { left: rules.net.time, water: spot.water, ...here() };
    version++;
  };

  /** Every dawn each trap fills a little (up to what it holds). */
  sim.events.on('time/phase', (p) => {
    if (p.phase !== 'dawn') return;
    for (const t of traps) {
      const n = rng.int(rules.trap.daily[0], rules.trap.daily[1]);
      for (let i = 0; i < n && t.catch.length < rules.trap.hold; i++) {
        const s = gearCatch(rules, rng, t.water, 'trap', true);
        if (s) t.catch.push(s.id);
      }
    }
    version++;
  });

  /** E beside a trap: empty it, or take an empty one back up. */
  const useTrap = (ctx: SimContext, i: number) => {
    const t = traps[i]!;
    if (t.catch.length) {
      for (const id of t.catch) {
        const s = rules.species.find((x) => x.id === id);
        if (s) d.bank(ctx, s);
      }
      ctx.events.emit('fishing/trap', { what: 'emptied', count: t.catch.length });
      t.catch = [];
    } else {
      traps.splice(i, 1);
      if (inventory.give(trapItem(), 1) > 0) inventory.drop(T.x[e] ?? 0, T.z[e] ?? 0, [{ item: trapItem(), count: 1 }]);
      ctx.events.emit('fishing/trap', { what: 'taken', count: traps.length });
    }
    version++;
  };

  /** The net in the water: he moved (it's lost), or its time is up (what it brought up). */
  const haul = (ctx: SimContext, x: number, z: number) => {
    if (!net) return;
    if (Math.hypot(x - net.x, z - net.z) > 0.6) {
      net = null;
      version++;
      return;
    }
    if ((net.left -= ctx.dt) > 0) return;
    const n = rng.int(rules.net.catch[0], rules.net.catch[1]);
    let got = 0;
    for (let i = 0; i < n; i++) {
      const s = gearCatch(rules, rng, net.water, 'net', night());
      if (!s) continue;
      d.bank(ctx, s);
      got++;
    }
    ctx.events.emit('fishing/net', { count: got, refused: false });
    net = null;
    version++;
  };

  /**
   * One step, before the rod: returns true when the gear took the key (or is busy). A net in the air
   * and a held spear keep Rook still; E beside a trap is the trap's.
   */
  const step = (ctx: SimContext, held: boolean, pressed: boolean): boolean => {
    const { x, z } = here();
    if (net) {
      haul(ctx, x, z);
      return true;
    }
    const t = trapNear(x, z);
    if (pressed && t >= 0) {
      useTrap(ctx, t);
      return true;
    }
    const spearing = spearReady(x, z) && player.Player.seated[e] !== 1;
    if (!spearing || !held) {
      spearHeld = 0;
      return spearing; // in the shallows with a spear, E is the spear's
    }
    spearHeld += ctx.dt;
    player.Player.state[e] = PlayerState.Repair;
    if (spearHeld < rules.spear.hold) return true;
    spearHeld = 0;
    const s = rng.next() < rules.spear.chance ? gearCatch(rules, rng, sim.water?.body(x, z) ?? 'lake', 'spear', night()) : null;
    if (s) d.bank(ctx, s);
    ctx.events.emit('fishing/speared', { hit: !!s });
    return true;
  };

  return {
    /** Items that are fishing gear used from the inventory (the content's `use.fish`). */
    know(item: string, kind: 'trap' | 'net') {
      gearOf.set(item, kind);
    },
    step,
    traps: () => traps as readonly Readonly<Trap>[],
    trapNear,
    netting: () => (net ? 1 - net.left / rules.net.time : null),
    spear: () => ({ ready: spearReady(here().x, here().z), progress: spearHeld / rules.spear.hold }),
    load(list: readonly Trap[]) {
      traps.length = 0;
      traps.push(...list.slice(0, rules.trap.max).map((t) => ({ ...t, catch: [...t.catch] })));
      version++;
    },
    version: () => version,
  };
}
