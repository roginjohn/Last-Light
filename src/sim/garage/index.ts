import * as v from 'valibot';
import type { Content } from '../../content';
import type { Vehicle } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { techOf } from '../crafting/tech';
import type { Inventory } from '../inventory';
import type { Container } from '../inventory/containers';
import { persist, S } from '../persist';
import type { PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { registerDonors, type Donors } from './donors';
import { fitRefusal, missingSlots, vehicleStats, type Fitted, type FullStats } from './stats';

/**
 * Why a garage action can't happen: garage (none standing), home (lift work is started at home),
 * busy (the lift is working), vehicle (no such vehicle), slot / kind / fits / tech (that part can't go
 * there), filled (take the old part off first), empty (nothing to take off), missing (no such part to
 * hand), room (nowhere to put the part taken off), max (no room at home for another vehicle), frame
 * (that isn't a frame of a vehicle).
 */
export type GarageRefusal =
  'garage' | 'home' | 'busy' | 'vehicle' | 'slot' | 'kind' | 'fits' | 'tech' | 'filled' | 'empty' | 'missing' | 'room' | 'max' | 'frame';

/** A vehicle kept at home (B34). `uid` is stable for the game; parts are by slot id. */
export interface OwnedVehicle {
  uid: number;
  vehicle: string;
  name: string;
  parts: Record<string, Fitted>;
}

/** The lift's work: fitting a part (taken from Rook's things already) or taking one off. */
interface GarageJob {
  uid: number;
  slot: string;
  kind: 'install' | 'remove';
  item: string;
  durability: number;
  /** Seconds done of `time`. */
  progress: number;
  time: number;
  /** A part taken off waits here until the stash or the backpack has room. */
  blocked: boolean;
}

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Fit a part from the backpack or the stash into a vehicle's slot (the lift works for `install` seconds). */
    'garage/install': { vehicle: number; slot: string; item: string };
    /** Take a fitted part off (it goes to the stash, else the backpack). */
    'garage/remove': { vehicle: number; slot: string };
    /** Stop the lift's work: a part being fitted goes back. */
    'garage/cancel': Record<string, never>;
    /** Start a crafted vehicle on the lift from its frame item. */
    'garage/start': { frame: string };
    /** Debug only (`?debug=1`, tests): every part and a frame into the stash, a wrench into the backpack. */
    'garage/debugKit': Record<string, never>;
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    'garage/started': { uid: number; vehicle: string; name: string };
    'garage/fitted': { uid: number; slot: string; item: string };
    'garage/removed': { uid: number; slot: string; item: string; where: 'backpack' | 'stash' };
    'garage/refused': { reason: GarageRefusal };
    /** Every required slot is filled: it can drive (B35). */
    'garage/ready': { uid: number; name: string };
  }
}

export interface Garage {
  hasGarage(): boolean;
  /** Where the (first standing) Garage is, or null. */
  garageAt(): { x: number; z: number; rot: 0 | 1 } | null;
  vehicles(): readonly OwnedVehicle[];
  defOf(vehicle: string): Vehicle | undefined;
  job(): Readonly<GarageJob> | null;
  stats(uid: number): FullStats | null;
  /** The required slots still empty (none: it drives). */
  missing(uid: number): string[];
  checkInstall(uid: number, slot: string, item: string): GarageRefusal | null;
  checkRemove(uid: number, slot: string): GarageRefusal | null;
  checkStart(frame: string): GarageRefusal | null;
  /** How many of a part Rook can hand the lift now (the backpack, and the stash at home), and the best one's durability. */
  have(item: string): { count: number; best: number };
  knows(tech: string): boolean;
  /** Rook is at home: the stash's parts can be handed over and lift work started. */
  atHome(): boolean;
  donors: Donors;
  version(): number;
}

const garages = new WeakMap<Simulation, Garage>();
export function getGarage(sim: Simulation): Garage | undefined {
  return garages.get(sim);
}

/**
 * The Garage and part slots (B34, GAME_PLAN §13, mockup 25). Vehicles are built on the Garage's lift
 * from parts in slots: the same idea as building sockets, and the system boats will use too. A part
 * is an item with a kind, the vehicles it fits, a quality (1–3) and a durability (its wear); the
 * vehicle's stats are its own plus its parts', and it drives once every required slot is filled.
 * The bicycle starts from a crafted frame; the pickup is restored from a donor found in the world
 * (stripped with a wrench, then hauled onto the lift). Fitting and taking off parts is lift work in
 * sim time, one job at a time, started at home; it goes on while Rook is away.
 */
export function registerGarage(sim: Simulation, content: Content, inventory: Inventory, base: BaseHandle, player: PlayerHandle): Garage {
  const rules = content.balance.vehicles;
  const defs = new Map(rules.vehicles.map((x) => [x.id, x]));
  const known = techOf(sim, content);
  const noise = getNoise(sim);
  const partOf = (item: string) => (content.items.has(item) ? content.items.get(item).part : undefined);
  let vehicles: OwnedVehicle[] = [];
  let job: GarageJob | null = null;
  let next = 1;
  let version = 0;
  const bump = () => version++;

  const hasGarage = () => base.standingOf(rules.garage) > 0;
  const garageAt = () => {
    const w = base.walls;
    const i = w.structure.findIndex((s, j) => s === rules.garage && w.exists[j] && w.active[j]);
    return i < 0 ? null : (w.cell[i] ?? null);
  };
  const find = (uid: number) => vehicles.find((x) => x.uid === uid);
  const stashHere = () => (inventory.stashReachable() ? inventory.stash : null);
  const sources = (): Container[] => [inventory.backpack, stashHere()].filter((c): c is Container => !!c);

  /** The best (least worn) one of a part Rook can hand over: its container and slot. */
  const bestOf = (item: string): { c: Container; i: number; durability: number } | null => {
    let best: { c: Container; i: number; durability: number } | null = null;
    for (const c of sources())
      c.slots.forEach((s, i) => {
        if (s?.item === item && (!best || s.durability > best.durability)) best = { c, i, durability: s.durability };
      });
    return best;
  };
  const have = (item: string) => {
    const count = sources().reduce((n, c) => n + c.count(item), 0);
    return { count, best: bestOf(item)?.durability ?? 0 };
  };

  const lift = (): GarageRefusal | null => {
    if (!hasGarage()) return 'garage';
    if (!inventory.stashReachable()) return 'home';
    return job ? 'busy' : null;
  };
  const checkInstall = (uid: number, slot: string, item: string): GarageRefusal | null => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    if (!veh || !def) return 'vehicle';
    const fit = fitRefusal(def, slot, partOf(item), (t) => known.has(t));
    if (fit) return fit;
    if (veh.parts[slot]) return 'filled';
    return lift() ?? (bestOf(item) ? null : 'missing');
  };
  /** Room for a part taken off: the stash first, then the backpack. */
  const roomFor = (item: string): Container | null =>
    [stashHere(), inventory.backpack].find((c) => !!c && c.room(item, inventory.rules) > 0) ?? null;
  const checkRemove = (uid: number, slot: string): GarageRefusal | null => {
    const veh = find(uid);
    if (!veh) return 'vehicle';
    const f = veh.parts[slot];
    if (!f) return 'empty';
    return lift() ?? (roomFor(f.item) ? null : 'room');
  };
  const frameOf = (item: string) => rules.vehicles.find((x) => x.obtained === 'craft' && x.frame === item);
  const checkStart = (frame: string): GarageRefusal | null => {
    if (!frameOf(frame)) return 'frame';
    if (!hasGarage()) return 'garage';
    if (!inventory.stashReachable()) return 'home';
    if (vehicles.length >= rules.max) return 'max';
    return bestOf(frame) ? null : 'missing';
  };

  /** A new vehicle at home: a crafted one from its frame, or a stripped donor (with what was left on it). */
  const add = (ctx: SimContext | null, def: Vehicle, name: string, parts: Record<string, Fitted>): OwnedVehicle => {
    const veh: OwnedVehicle = { uid: next++, vehicle: def.id, name, parts };
    vehicles.push(veh);
    bump();
    (ctx?.events ?? sim.events).emit('garage/started', { uid: veh.uid, vehicle: def.id, name });
    return veh;
  };
  const nameFor = (def: Vehicle) => {
    const n = vehicles.filter((x) => x.vehicle === def.id).length;
    return n ? `${def.name} ${n + 1}` : def.name;
  };

  const refuse = (ctx: SimContext, reason: GarageRefusal) => ctx.events.emit('garage/refused', { reason });
  const install = (ctx: SimContext, uid: number, slot: string, item: string) => {
    const why = checkInstall(uid, slot, item);
    const b = bestOf(item);
    if (why || !b) return refuse(ctx, why ?? 'missing');
    b.c.slots[b.i] = null;
    inventory.bump();
    job = { uid, slot, kind: 'install', item, durability: b.durability, progress: 0, time: rules.install, blocked: false };
    bump();
  };
  const remove = (ctx: SimContext, uid: number, slot: string) => {
    const why = checkRemove(uid, slot);
    const veh = find(uid),
      f = veh?.parts[slot];
    if (why || !veh || !f) return refuse(ctx, why ?? 'empty');
    job = { uid, slot, kind: 'remove', item: f.item, durability: f.durability, progress: 0, time: rules.remove, blocked: false };
    bump();
  };
  const start = (ctx: SimContext, frame: string) => {
    const why = checkStart(frame);
    const def = frameOf(frame),
      b = bestOf(frame);
    if (why || !def || !b) return refuse(ctx, why ?? 'missing');
    b.c.slots[b.i] = null;
    inventory.bump();
    add(ctx, def, nameFor(def), {});
  };
  /** Stops the lift: a part being fitted goes back to Rook's things (the stash first). */
  const cancel = () => {
    if (!job) return;
    if (job.kind === 'install') {
      const into = roomFor(job.item) ?? inventory.backpack;
      if (into.add(job.item, 1, inventory.rules, job.durability) > 0) return; // nowhere to put it: keep working
      inventory.bump();
    }
    job = null;
    bump();
  };

  /** The lift's work goes on (also while Rook is away). */
  const work = (ctx: SimContext) => {
    const j = job;
    if (!j) return;
    const veh = find(j.uid);
    if (!veh) return void ((job = null), bump());
    if (!hasGarage()) return; // a wrecked garage waits for repair
    j.progress = Math.min(j.time, j.progress + ctx.dt);
    if (j.progress < j.time) return;
    const at = garageAt();
    if (j.kind === 'install') {
      const wasMissing = missing(veh.uid).length > 0;
      veh.parts[j.slot] = { item: j.item, durability: j.durability };
      ctx.events.emit('garage/fitted', { uid: veh.uid, slot: j.slot, item: j.item });
      if (wasMissing && missing(veh.uid).length === 0) ctx.events.emit('garage/ready', { uid: veh.uid, name: veh.name });
    } else {
      const into = [inventory.stash, inventory.backpack].find((c) => !!c && c.room(j.item, inventory.rules) > 0);
      if (!into) return void (j.blocked || ((j.blocked = true), bump()));
      into.add(j.item, 1, inventory.rules, j.durability);
      inventory.bump();
      veh.parts = Object.fromEntries(Object.entries(veh.parts).filter(([slot]) => slot !== j.slot));
      ctx.events.emit('garage/removed', {
        uid: veh.uid,
        slot: j.slot,
        item: j.item,
        where: into === inventory.stash ? 'stash' : 'backpack',
      });
    }
    if (at) noise.emit(at.x, at.z, rules.noise, sim.tick * ctx.dt);
    job = null;
    bump();
  };

  const debugKit = () => {
    const stash = inventory.stash ?? inventory.backpack;
    const parts = content.items.all.filter((i) => i.part || rules.vehicles.some((x) => x.frame === i.id));
    for (const i of parts) stash.add(i.id, 1, inventory.rules, inventory.wearOf(i.id));
    inventory.backpack.add(rules.strip.tool, 1, inventory.rules, inventory.wearOf(rules.strip.tool));
    for (const x of rules.vehicles) for (const s of x.slots) if (s.tech) known.add(s.tech);
    inventory.bump();
    bump();
  };

  const missing = (uid: number) => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    return veh && def ? missingSlots(def, veh.parts) : [];
  };

  const donors = registerDonors(sim, content, inventory, base, player, {
    full: () => vehicles.length >= rules.max,
    hasGarage,
    add: (ctx, donor, parts) => {
      const def = defs.get(donor.vehicle);
      if (def) add(ctx, def, donor.name, parts);
    },
  });

  sim.addSystem(
    'garage',
    (ctx) => {
      for (const c of ctx.commands) {
        if (c.type === 'garage/install') install(ctx, c.payload.vehicle, c.payload.slot, c.payload.item);
        else if (c.type === 'garage/remove') remove(ctx, c.payload.vehicle, c.payload.slot);
        else if (c.type === 'garage/cancel') cancel();
        else if (c.type === 'garage/start') start(ctx, c.payload.frame);
        else if (c.type === 'garage/debugKit') debugKit();
      }
      work(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  // Saves (B34): the vehicles with their parts, the lift's job and the next id. Parts and vehicles
  // no longer in the content are dropped.
  const FittedS = v.object({ item: v.string(), durability: S.num });
  persist(sim, {
    key: 'garage',
    schema: v.object({
      next: S.int,
      vehicles: v.array(v.object({ uid: S.int, vehicle: v.string(), name: v.string(), parts: v.record(v.string(), FittedS) })),
      job: v.nullable(
        v.object({
          uid: S.int,
          slot: v.string(),
          kind: v.picklist(['install', 'remove']),
          item: v.string(),
          durability: S.num,
          progress: S.num,
          time: S.num,
          blocked: v.boolean(),
        }),
      ),
    }),
    save: () => ({
      next,
      vehicles: vehicles.map((x) => ({ ...x, parts: Object.fromEntries(Object.entries(x.parts).map(([k, f]) => [k, { ...f }])) })),
      job: job ? { ...job } : null,
    }),
    load: (d) => {
      next = d.next;
      vehicles = d.vehicles
        .filter((x) => defs.has(x.vehicle))
        .map((x) => ({ ...x, parts: Object.fromEntries(Object.entries(x.parts).filter(([, f]) => partOf(f.item))) }));
      job = d.job && find(d.job.uid) && content.items.has(d.job.item) ? { ...d.job } : null;
      bump();
    },
  });

  const handle: Garage = {
    hasGarage,
    garageAt,
    vehicles: () => vehicles,
    defOf: (id) => defs.get(id),
    job: () => job,
    stats: (uid) => {
      const veh = find(uid),
        def = veh && defs.get(veh.vehicle);
      return veh && def ? vehicleStats(def, veh.parts, partOf, rules.wornShare) : null;
    },
    missing,
    checkInstall,
    checkRemove,
    checkStart,
    have,
    knows: (t) => known.has(t),
    atHome: () => inventory.stashReachable(),
    donors,
    version: () => version + donors.version(),
  };
  garages.set(sim, handle);
  return handle;
}
