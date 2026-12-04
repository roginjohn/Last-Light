import { addComponent } from 'bitecs';
import type { Content } from '../../content';
import type { Vehicle } from '../../content/schemas';
import type { WorldMap } from '../../world';
import type { NoiseBoard } from '../ai/senses';
import type { BaseHandle } from '../base';
import type { Combat } from '../combat';
import type { Garage, OwnedVehicle } from '../garage';
import type { FullStats } from '../garage/stats';
import type { SimContext, Simulation } from '../simulation';
import type { Zombies } from '../zombies';
import type { Float } from './buoyancy';
import type { Car } from './handling';

/** A vehicle in the world (B35): its body and what it's doing. */
export interface CarState extends Car {
  uid: number;
  /** Its entity: the renderer and the camera follow its transform. */
  eid: number;
  lights: boolean;
  /** Static collider while parked (−1 while driven or towed). */
  box: number;
  /** A boat's hull on the water (B36). */
  float?: Float;
  /** Its sail is up (B49): it sails, silent, instead of using its engine or oars. */
  sail?: boolean;
}

/** One vehicle's car, its owned record and its definition (the three things most rules need). */
export interface Ride {
  c: CarState;
  veh: OwnedVehicle;
  def: Vehicle;
  h: NonNullable<Vehicle['handling']>;
}

/** What the driving module's parts share. */
export interface DriveWorld {
  sim: Simulation;
  content: Content;
  rules: Content['balance']['vehicles']['drive'];
  map: WorldMap;
  combat: Combat;
  zombies: Zombies;
  noise: NoiseBoard;
  garage: Garage;
  base: BaseHandle;
  cars: Map<number, CarState>;
  /** The vehicle driven now, or null. */
  driving: number | null;
  /** Sim times of the next engine noise and zombie blows, the last horn, and the night hour last battered. */
  timers: { noise: number; horn: number; blow: number; nightHour: number };
  statsOf(uid: number): FullStats | null;
  /** The weather's waves now (1 calm; a storm more): a rowboat stays off a rough sea (B37). */
  waves(): number;
  /** Rook's stamina: rowing spends it (B36). */
  stamina: { get(): number; spend(n: number): void };
  /** Something about the vehicles changed: views and the garage refresh. */
  bump(): void;
  /** A required part wore out: the vehicle won't drive until it's mended. */
  broke(ctx: SimContext, veh: OwnedVehicle, slot: string): void;
}

/** Parked vehicles beside the garage: this far apart (m). */
const PARK = 3.4;

export function rideOf(w: DriveWorld, uid: number): Ride | null {
  const c = w.cars.get(uid);
  const veh = w.garage.vehicles().find((x) => x.uid === uid);
  const def = veh && w.garage.defOf(veh.vehicle);
  return c && veh && def?.handling ? { c, veh, def, h: def.handling } : null;
}

/** Parked: a collider so Rook and zombies go round it. */
export function park(w: DriveWorld, c: CarState, h: Ride['h']): void {
  if (c.box < 0) c.box = w.sim.collision.addBox({ x: c.x, z: c.z, hw: h.width / 2, hd: h.length / 2, rot: c.heading });
}
export function unpark(w: DriveWorld, c: CarState): void {
  if (c.box >= 0) w.sim.collision.remove(c.box);
  c.box = -1;
}
/** Where it stands now goes in the garage's save part. */
export const keep = (c: CarState, veh: OwnedVehicle): void => void (veh.at = { x: c.x, z: c.z, rot: c.heading });

/** Where a vehicle without a place parks: beside the Garage (or home), side by side; a boat at a launch spot. */
function spotFor(w: DriveWorld, i: number, def: Vehicle): { x: number; z: number; rot: number } {
  const launch = isBoat(def.handling) ? launchSpot(w, i, def.launch) : null;
  if (launch) return launch;
  const g = w.garage.garageAt();
  const rot = g ? g.rot * (Math.PI / 2) : 0;
  const side = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1);
  const ox = g?.x ?? w.base.home.x + 6,
    oz = g?.z ?? w.base.home.z + 6;
  return { x: ox + Math.cos(rot) * side * PARK, z: oz - Math.sin(rot) * side * PARK, rot };
}

/** A car for every vehicle at home or out in the world; vehicles gone are let go. */
export function syncCars(w: DriveWorld): void {
  const { sim, cars } = w;
  const list = w.garage.vehicles();
  list.forEach((veh, i) => {
    const def = w.garage.defOf(veh.vehicle);
    if (!def?.handling) return;
    const had = cars.get(veh.uid);
    if (had) return void (had.box >= 0 && veh.at && moved(had, veh.at) && reparkAt(w, had, veh.at, def.handling));
    const at = veh.at ?? spotFor(w, i, def);
    if (!veh.at && isBoat(def.handling)) veh.moored = true; // a launch spot is by a mooring
    const eid = sim.spawn(at.x, w.map.heightAt(at.x, at.z), at.z, at.rot);
    addComponent(sim.world, eid, sim.c.Visual);
    sim.c.Visual.kind[eid] = 'vehicle';
    const c: CarState = { uid: veh.uid, eid, x: at.x, z: at.z, heading: at.rot, vx: 0, vz: 0, lights: false, box: -1 };
    cars.set(veh.uid, c);
    keep(c, veh);
    if (!list.some((x) => x.tow === veh.uid)) park(w, c, def.handling);
  });
  for (const [uid, c] of cars)
    if (!list.some((x) => x.uid === uid)) {
      unpark(w, c);
      sim.despawn(c.eid);
      cars.delete(uid);
    }
}

const moved = (c: CarState, at: { x: number; z: number; rot: number }) =>
  Math.abs(c.x - at.x) + Math.abs(c.z - at.z) + Math.abs(c.heading - at.rot) > 1e-3;
/** A parked vehicle whose saved place differs (a save was loaded): it's put back there. */
function reparkAt(w: DriveWorld, c: CarState, at: { x: number; z: number; rot: number }, h: Ride['h']): void {
  unpark(w, c);
  Object.assign(c, { x: at.x, z: at.z, heading: at.rot, vx: 0, vz: 0 });
  park(w, c, h);
}

/** The vehicle whose side is nearest (x, z), within reach. */
export function nearest(w: DriveWorld, x: number, z: number): Ride | null {
  let best: Ride | null = null,
    bestD = Infinity;
  for (const uid of w.cars.keys()) {
    const r = rideOf(w, uid);
    if (!r) continue;
    const d = Math.hypot(x - r.c.x, z - r.c.z) - r.h.length / 2;
    if (d < w.rules.reach && d < bestD) [best, bestD] = [r, d];
  }
  return best;
}

/** The vehicle a trailer is hitched to, if any. */
export const towerOf = (w: DriveWorld, trailer: number): OwnedVehicle | undefined => w.garage.vehicles().find((x) => x.tow === trailer);

/** A vehicle that can tow (not exposed, not itself towed, nothing hitched), parked with its tail at the trailer's hitch. */
export function towCandidate(w: DriveWorld, t: Ride): OwnedVehicle | undefined {
  const hx = t.c.x + Math.sin(t.c.heading) * (t.h.length / 2),
    hz = t.c.z + Math.cos(t.c.heading) * (t.h.length / 2);
  return w.garage.vehicles().find((veh) => {
    const r = rideOf(w, veh.uid);
    if (!r || r.def.towed || r.h.exposed || veh.tow !== undefined) return false;
    const rx = r.c.x - Math.sin(r.c.heading) * (r.h.length / 2),
      rz = r.c.z - Math.cos(r.c.heading) * (r.h.length / 2);
    return Math.hypot(rx - hx, rz - hz) < w.rules.reach * 1.6;
  });
}

/** A boat (B36): a vehicle whose handling has a draft. */
export const isBoat = (h: Ride['h'] | undefined): boolean => !!h?.draft;

/** Where a boat without a place waits: at the first launch spot, side by side along the shore. */
export function launchSpot(w: DriveWorld, i: number, launch?: string): { x: number; z: number; rot: number } | null {
  const list = w.content.balance.vehicles.water.launches;
  const l = list.find((x) => x.id === launch) ?? list[0];
  if (!l) return null;
  const side = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1);
  return { x: l.x + Math.cos(l.rot) * side * 2.6, z: l.z - Math.sin(l.rot) * side * 2.6, rot: l.rot };
}
