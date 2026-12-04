import type { Content } from '../../content';
import type { Vehicle } from '../../content/schemas';
import { getNoise } from '../ai/senses';
import type { BaseHandle } from '../base';
import { techOf } from '../crafting/tech';
import type { Inventory } from '../inventory';
import type { Container } from '../inventory/containers';
import { setGarage } from './handle';
import { persist } from '../persist';
import type { PlayerHandle } from '../player';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { registerDonors } from './donors';
import { GarageSave, loadGarage, saveGarage } from './save';
import { fitRefusal, missingSlots, vehicleStats, type Fitted, type FullStats } from './stats';
import type { GarageJob, OwnedVehicle } from './types';

export type { OwnedVehicle } from './types';
export type { Garage, GarageRefusal } from './api';
import type { Garage, GarageRefusal } from './api';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Fit a part from the backpack or the stash into a vehicle's slot (the lift works for `install` seconds). */
    'garage/install': { vehicle: number; slot: string; item: string };
    /** Take a fitted part off (it goes to the stash, else the backpack). */
    'garage/remove': { vehicle: number; slot: string };
    /** Repair a fitted part (B35): its cost is paid now; the lift gives back a share of its durability. */
    'garage/repair': { vehicle: number; slot: string };
    /** Stop the lift's work: a part being fitted goes back. */
    'garage/cancel': Record<string, never>;
    /** Start a crafted vehicle on the lift from its frame item. */
    'garage/start': { frame: string };
    /** Debug only (`?debug=1`, tests): every part and a frame into the stash, a wrench into the backpack. */
    'garage/debugKit': Record<string, never>;
    /** Paint and a decal (B49): 'factory' paint is as it came; a change costs the looks' cost. */
    'garage/look': { vehicle: number; paint: string; decal: string };
    /** A new name (B49: the nameplate, a boat's name on its bow); free. */
    'garage/name': { vehicle: number; name: string };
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
    /** Repainted, a decal on, or renamed (B49). */
    'garage/looked': { uid: number; name: string };
  }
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
  const stationOf = (def: Vehicle | undefined) => def?.station ?? rules.garage;
  const hasStation = (vehicle: string) => base.standingOf(stationOf(defs.get(vehicle))) > 0;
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

  const lift = (def: Vehicle): GarageRefusal | null => {
    if (!hasStation(def.id)) return stationOf(def) === rules.garage ? 'garage' : 'dock';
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
    return lift(def) ?? (bestOf(item) ? null : 'missing');
  };
  /** Room for a part taken off: the stash first, then the backpack. */
  const roomFor = (item: string): Container | null =>
    [stashHere(), inventory.backpack].find((c) => !!c && c.room(item, inventory.rules) > 0) ?? null;
  const checkRemove = (uid: number, slot: string): GarageRefusal | null => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    if (!veh || !def) return 'vehicle';
    const f = veh.parts[slot];
    if (!f) return 'empty';
    return lift(def) ?? (roomFor(f.item) ? null : 'room');
  };
  const repairCost = rules.repair.cost;
  const checkRepair = (uid: number, slot: string): GarageRefusal | null => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    const f = veh?.parts[slot],
      p = f && partOf(f.item);
    if (!def || !f || !p) return def ? 'empty' : 'vehicle';
    if (f.durability >= p.durability) return 'whole';
    return lift(def) ?? (repairCost.every((k) => have(k.item).count >= k.count) ? null : 'missing');
  };
  const frameOf = (item: string) => rules.vehicles.find((x) => x.obtained === 'craft' && x.frame === item);
  const checkStart = (frame: string): GarageRefusal | null => {
    const def = frameOf(frame);
    if (!def) return 'frame';
    if (!hasStation(def.id)) return stationOf(def) === rules.garage ? 'garage' : 'dock';
    if (!inventory.stashReachable()) return 'home';
    if (vehicles.length >= rules.max) return 'max';
    return bestOf(frame) ? null : 'missing';
  };

  /** A new vehicle at home: a crafted one from its frame, or a stripped donor (with what was left on it). */
  const add = (ctx: SimContext | null, def: Vehicle, name: string, parts: Record<string, Fitted>): OwnedVehicle => {
    const veh: OwnedVehicle = { uid: next++, vehicle: def.id, name, parts, fuel: 0 };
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
  const repair = (ctx: SimContext, uid: number, slot: string) => {
    const why = checkRepair(uid, slot);
    const f = find(uid)?.parts[slot];
    if (why || !f) return refuse(ctx, why ?? 'empty');
    for (const k of repairCost) {
      const left = k.count - inventory.backpack.remove(k.item, k.count);
      if (left > 0) stashHere()?.remove(k.item, left);
    }
    inventory.bump();
    job = { uid, slot, kind: 'repair', item: f.item, durability: f.durability, progress: 0, time: rules.repair.time, blocked: false };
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
    if (job.kind === 'repair') for (const k of repairCost) (roomFor(k.item) ?? inventory.backpack).add(k.item, k.count, inventory.rules);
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
    if (!hasStation(veh.vehicle)) return; // a wrecked garage or dock waits for repair
    j.progress = Math.min(j.time, j.progress + ctx.dt);
    if (j.progress < j.time) return;
    if (!finish(ctx, j, veh)) return;
    const at = garageAt();
    if (at) noise.emit(at.x, at.z, rules.noise, sim.tick * ctx.dt);
    job = null;
    bump();
  };
  /** A finished job takes effect; false while a part taken off waits for room. */
  const finish = (ctx: SimContext, j: GarageJob, veh: OwnedVehicle): boolean => {
    if (j.kind === 'install') {
      const wasMissing = missing(veh.uid).length > 0;
      veh.parts[j.slot] = { item: j.item, durability: j.durability };
      ctx.events.emit('garage/fitted', { uid: veh.uid, slot: j.slot, item: j.item });
      if (wasMissing && missing(veh.uid).length === 0) ctx.events.emit('garage/ready', { uid: veh.uid, name: veh.name });
    } else if (j.kind === 'repair') {
      const f = veh.parts[j.slot],
        p = f && partOf(f.item);
      if (f && p) f.durability = Math.min(p.durability, f.durability + rules.repair.share * p.durability);
      ctx.events.emit('garage/fitted', { uid: veh.uid, slot: j.slot, item: j.item });
    } else {
      const into = [inventory.stash, inventory.backpack].find((c) => !!c && c.room(j.item, inventory.rules) > 0);
      if (!into) {
        if (!j.blocked) bump();
        j.blocked = true;
        return false;
      }
      into.add(j.item, 1, inventory.rules, j.durability);
      inventory.bump();
      veh.parts = Object.fromEntries(Object.entries(veh.parts).filter(([slot]) => slot !== j.slot));
      const where = into === inventory.stash ? 'stash' : 'backpack';
      ctx.events.emit('garage/removed', { uid: veh.uid, slot: j.slot, item: j.item, where });
    }
    return true;
  };

  // Paint, decals and a name (B49).
  const looks = rules.looks;
  const lookOf = (veh: OwnedVehicle) => veh.look ?? { paint: 'factory', decal: 'none' };
  const checkLook = (uid: number, paint: string, decal: string): GarageRefusal | null => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    if (!veh || !def || !looks) return 'vehicle';
    if ((paint !== 'factory' && !looks.paints.some((p) => p.id === paint)) || !looks.decals.some((d) => d.id === decal)) return 'kind';
    if (!hasStation(def.id)) return stationOf(def) === rules.garage ? 'garage' : 'dock';
    if (!inventory.stashReachable()) return 'home';
    const now = lookOf(veh);
    if (now.paint === paint && now.decal === decal) return 'whole';
    return looks.cost.every((k) => have(k.item).count >= k.count) ? null : 'missing';
  };
  const look = (ctx: SimContext, uid: number, paint: string, decal: string) => {
    const why = checkLook(uid, paint, decal);
    const veh = find(uid);
    if (why || !veh || !looks) return refuse(ctx, why ?? 'vehicle');
    for (const k of looks.cost) {
      const left = k.count - inventory.backpack.remove(k.item, k.count);
      if (left > 0) stashHere()?.remove(k.item, left);
    }
    inventory.bump();
    veh.look = { paint, decal };
    bump();
    ctx.events.emit('garage/looked', { uid, name: veh.name });
  };
  const rename = (ctx: SimContext, uid: number, name: string) => {
    const veh = find(uid);
    const clean = name
      .replace(/[^\p{L}\p{N} '.-]/gu, '')
      .trim()
      .slice(0, 20);
    if (!veh || !clean) return refuse(ctx, 'vehicle');
    veh.name = clean;
    bump();
    ctx.events.emit('garage/looked', { uid, name: clean });
  };
  const paintOf = (uid: number) => {
    const p = find(uid)?.look?.paint;
    return looks?.paints.find((x) => x.id === p)?.color;
  };

  const debugKit = () => {
    const stash = inventory.stash ?? inventory.backpack;
    const parts = content.items.all.filter((i) => i.part || rules.vehicles.some((x) => x.frame === i.id));
    for (const i of parts) stash.add(i.id, 1, inventory.rules, inventory.wearOf(i.id));
    inventory.backpack.add(rules.strip.tool, 1, inventory.rules, inventory.wearOf(rules.strip.tool));
    stash.add(rules.drive.fuel, 20, inventory.rules);
    for (const x of rules.vehicles) for (const s of x.slots) if (s.tech) known.add(s.tech);
    inventory.bump();
    bump();
  };

  const missing = (uid: number) => {
    const veh = find(uid);
    return veh && defs.has(veh.vehicle) ? missingSlots(defs.get(veh.vehicle)!, veh.parts) : [];
  };

  const donors = registerDonors(sim, content, inventory, base, player, {
    full: () => vehicles.length >= rules.max,
    hasStation,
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
        else if (c.type === 'garage/repair') repair(ctx, c.payload.vehicle, c.payload.slot);
        else if (c.type === 'garage/cancel') cancel();
        else if (c.type === 'garage/start') start(ctx, c.payload.frame);
        else if (c.type === 'garage/debugKit') debugKit();
        else if (c.type === 'garage/look') look(ctx, c.payload.vehicle, c.payload.paint, c.payload.decal);
        else if (c.type === 'garage/name') rename(ctx, c.payload.vehicle, c.payload.name);
      }
      work(ctx);
    },
    MOVEMENT_ORDER - 3,
  );

  // Saves (B34, B35): see save.ts.
  persist(sim, {
    key: 'garage',
    schema: GarageSave,
    save: () => saveGarage(next, vehicles, job),
    load: (d) => {
      ({ next, vehicles, job } = loadGarage(d, {
        vehicle: (id) => defs.has(id),
        part: (item) => !!partOf(item),
        item: (id) => content.items.has(id),
      }));
      bump();
    },
  });

  /** A vehicle's stats from its parts. */
  const statsOf = (uid: number): FullStats | null => {
    const veh = find(uid),
      def = veh && defs.get(veh.vehicle);
    return veh && def ? vehicleStats(def, veh.parts, partOf, rules.wornShare) : null;
  };

  const handle: Garage = {
    hasGarage,
    hasStation,
    garageAt,
    vehicles: () => vehicles,
    defOf: (id) => defs.get(id),
    job: () => job,
    stats: (uid) => statsOf(uid),
    missing,
    checkInstall,
    checkRemove,
    checkStart,
    checkRepair,
    changed: bump,
    adopt: (id, name, parts) => (defs.has(id) ? add(null, defs.get(id)!, name, parts) : null),
    have,
    knows: (t) => known.has(t),
    paintOf,
    checkLook,
    atHome: () => inventory.stashReachable(),
    donors,
    version: () => version + donors.version(),
  };
  setGarage(sim, handle);
  return handle;
}
