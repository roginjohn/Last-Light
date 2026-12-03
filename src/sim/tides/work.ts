import type { Content } from '../../content';
import { worldSites } from '../../world';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { PlayerState, type PlayerHandle } from '../player';
import { getScavenge } from '../scavenge';
import type { SimContext, Simulation } from '../simulation';
import type { LureKind } from './tide';

declare module '../../core/events' {
  interface GameEventMap {
    /** A lure was set down or rigged (B47), or couldn't be (`refused`: nowhere to set a charge, a car already wailing). */
    'tides/lure': { kind: LureKind | 'charge'; what: 'set' | 'refused' };
    /** A bridge charge went off (the bridge is gone), or Rook rebuilt the bridge (B47). */
    'tides/bridge': { id: string; name: string; what: 'armed' | 'blown' | 'rebuilt' };
    /** Rook looked out from a lookout (B47): `seen` tides within its range. */
    'tides/lookout': { name: string; seen: number };
  }
}

type Rules = NonNullable<Content['balance']['tides']>;

export interface Bridge {
  id: string;
  name: string;
  x: number;
  z: number;
  len: number;
  width: number;
  axis: 'x' | 'z';
  /** Where its deck meets each bank (rebuilt from there). */
  ends: { x: number; z: number }[];
}

/** Something Rook holds E at for the tides: a searched car to rig its alarm, a blown bridge's end, a lookout. */
type TideTarget = { kind: 'alarm' | 'rebuild' | 'lookout'; id: string; name: string; x: number; z: number };

/** What the work asks of the tides. */
export interface TideActions {
  /** A lure at (x, z); false when one of that kind is already sounding there. */
  lure(kind: LureKind, x: number, z: number): boolean;
  blown(id: string): boolean;
  blow(ctx: SimContext, id: string): void;
  rebuild(id: string): void;
  /** Spots every tide within `range` of (x, z); how many. */
  spot(x: number, z: number, range: number): number;
  /** Whether a car alarm is sounding at (x, z). */
  wailing(x: number, z: number): boolean;
}

export interface TideWork {
  near(x: number, z: number): TideTarget | null;
  /** Why the target can't be worked: parts missing, or the car's alarm is already going. */
  why(x: number, z: number): 'cost' | 'busy' | null;
  progress(): number;
  /** The charge set at a bridge: which, and seconds left. */
  armed(): { bridge: string; left: number } | null;
  /** A bridge Rook could blow with a charge from his pack (he's near it and has one), or null. */
  chargeable(x: number, z: number): Bridge | null;
  step(ctx: SimContext): void;
  save(): [string, number] | null;
  load(a: [string, number] | null): void;
}

/** Metres from (x, z) to a bridge's deck (0 on it). */
export function toDeck(b: Bridge, x: number, z: number): number {
  const [along, across] = b.axis === 'x' ? [x - b.x, z - b.z] : [z - b.z, x - b.x];
  return Math.hypot(Math.max(0, Math.abs(along) - b.len / 2), Math.max(0, Math.abs(across) - b.width / 2));
}

/**
 * Rook's hands in the tides (B47): lures set down from the pack (a firework, a looping radio, a
 * pumpkin pile), a car alarm rigged at a searched car (hold E, a battery), a bridge charge set
 * near a bridge (it blows after its fuse), a blown bridge rebuilt (hold E at an end, with the
 * timber), and a lookout climbed (hold E) to spot the tides around it.
 */
export function registerTideWork(
  sim: Simulation,
  content: Content,
  rules: Rules,
  bridges: readonly Bridge[],
  inventory: Inventory,
  player: PlayerHandle,
  base: BaseHandle,
  act: TideActions,
): TideWork {
  const combat = getCombat(sim, content);
  const noise = getNoise(sim);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const cars = worldSites(content).filter((s) => s.kind === 'car-trunk');
  const lureOf = new Map<string, LureKind | 'charge'>();
  for (const kind of ['firework', 'radio', 'pile'] as const) lureOf.set(rules.lures[kind].item, kind);
  lureOf.set(rules.charge.item, 'charge');
  let armed: { bridge: string; left: number } | null = null,
    held = 0,
    holding: string | null = null;

  const chargeable = (x: number, z: number) =>
    armed || inventory.backpack.count(rules.charge.item) <= 0
      ? null
      : (bridges.find((b) => !act.blown(b.id) && toDeck(b, x, z) <= rules.charge.reach) ?? null);

  // Set down from the pack: a lure at Rook's feet, or a charge at the bridge he's by.
  sim.events.on('inventory/use', ({ item, from, slot }) => {
    const kind = lureOf.get(item);
    if (!kind) return;
    const c = from === 'stash' ? inventory.stash : inventory.backpack;
    const s = c?.slots[slot];
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    if (!c || !s || s.item !== item || player.Player.seated[e]) return void sim.events.emit('tides/lure', { kind, what: 'refused' });
    if (kind === 'charge') {
      const b = bridges.find((br) => !act.blown(br.id) && toDeck(br, x, z) <= rules.charge.reach);
      if (!b || armed) return void sim.events.emit('tides/lure', { kind, what: 'refused' });
      armed = { bridge: b.id, left: rules.charge.fuse };
      sim.events.emit('tides/bridge', { id: b.id, name: b.name, what: 'armed' });
    } else if (!act.lure(kind, x, z)) return void sim.events.emit('tides/lure', { kind, what: 'refused' });
    if (--s.count <= 0) c.slots[slot] = null;
    inventory.bump();
    sim.events.emit('tides/lure', { kind, what: 'set' });
  });

  const targets = (): TideTarget[] => [
    ...cars.map((c, i) => ({ kind: 'alarm' as const, id: `car-${i}`, name: 'car', x: c.x, z: c.z })),
    ...bridges
      .filter((b) => act.blown(b.id))
      .flatMap((b) => b.ends.map((p, i) => ({ kind: 'rebuild' as const, id: `${b.id}#${i}`, name: b.name, ...p }))),
    ...rules.lookouts.map((l) => ({ kind: 'lookout' as const, id: l.id, name: l.name, x: l.x, z: l.z })),
  ];
  const reachOf = { alarm: rules.lures.alarm.reach, rebuild: rules.rebuild.reach, lookout: rules.lookout.reach };
  const near = (x: number, z: number): TideTarget | null => {
    let best: TideTarget | null = null,
      d = Infinity;
    for (const t of targets()) {
      const dt = Math.hypot(t.x - x, t.z - z);
      if (dt <= reachOf[t.kind] && dt < d) [best, d] = [t, dt];
    }
    return best;
  };
  const costOf = (t: TideTarget) => (t.kind === 'alarm' ? rules.lures.alarm.cost : t.kind === 'rebuild' ? rules.rebuild.cost : []);
  const why = (x: number, z: number) => {
    const t = near(x, z);
    if (!t) return null;
    if (t.kind === 'alarm' && act.wailing(t.x, t.z)) return 'busy';
    return costOf(t).every((c) => inventory.backpack.count(c.item) >= c.count) ? null : 'cost';
  };
  const holdOf = (t: TideTarget) =>
    t.kind === 'alarm' ? rules.lures.alarm.hold : t.kind === 'rebuild' ? rules.rebuild.hold : rules.lookout.hold;
  base.claim((x, z) => near(x, z) !== null);

  const finish = (t: TideTarget) => {
    for (const c of costOf(t)) inventory.backpack.remove(c.item, c.count);
    inventory.bump();
    if (t.kind === 'alarm') {
      act.lure('alarm', t.x, t.z);
      sim.events.emit('tides/lure', { kind: 'alarm', what: 'set' });
    } else if (t.kind === 'rebuild') act.rebuild(t.id.split('#')[0]!);
    else sim.events.emit('tides/lookout', { name: t.name, seen: act.spot(t.x, t.z, rules.lookouts.find((l) => l.id === t.id)!.range) });
  };

  /** What Rook is holding E at, if anything (not mid-dodge, attack or sprint, seated or dead; a wall repair or a search goes first). */
  const pressedAt = (x: number, z: number): TideTarget | null => {
    if (!player.Player.interact[e] || combat.isDead(e) || player.Player.seated[e]) return null;
    const st = player.Player.state[e];
    if (st === PlayerState.Dodge || st === PlayerState.Attack || st === PlayerState.Sprint) return null;
    if (base.repairable(x, z) >= 0 || (getScavenge(sim)?.target() ?? -1) >= 0) return null;
    return near(x, z);
  };
  const work = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const t = pressedAt(x, z);
    if (!t || why(x, z)) return void ((held = 0), (holding = t?.id ?? null));
    if (holding !== t.id) [held, holding] = [0, t.id];
    player.Player.state[e] = PlayerState.Repair;
    V.x[e] = V.z[e] = 0;
    T.rot[e] = Math.atan2(t.x - x, t.z - z);
    if (held === 0 && t.kind === 'rebuild') noise.emit(t.x, t.z, rules.rebuild.noise, sim.tick * ctx.dt, true);
    held += ctx.dt;
    if (held < holdOf(t)) return;
    held = 0;
    finish(t);
  };

  return {
    near,
    why,
    progress: () => {
      const t = holding ? targets().find((x) => x.id === holding) : null;
      return t ? Math.min(1, held / holdOf(t)) : 0;
    },
    armed: () => armed,
    chargeable,
    step(ctx) {
      work(ctx);
      if (armed && (armed.left -= ctx.dt) <= 0) {
        const id = armed.bridge;
        armed = null;
        act.blow(ctx, id);
      }
    },
    save: () => (armed ? [armed.bridge, armed.left] : null),
    load: (a) => void (armed = a && bridges.some((b) => b.id === a[0]) ? { bridge: a[0], left: a[1] } : null),
  };
}
