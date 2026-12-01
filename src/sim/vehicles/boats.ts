import type { SimContext } from '../simulation';
import { afloat, driftOf, floatStep, mooringAt, restingFloat, rowing, swell } from './buoyancy';
import { park, rideOf, unpark, type CarState, type DriveWorld, type Ride } from './world';

/** A boat (B36): a vehicle whose handling has a draft. */
export const isBoat = (h: Ride['h'] | undefined): boolean => !!h?.draft;

/** The water's depth and surface level at (x, z) (the ground's height on land). */
export function waterAt(w: DriveWorld, x: number, z: number): { depth: number; level: number; flow: { x: number; z: number } | null } {
  const s = w.map.water.surfaceAt(x, z);
  return { depth: w.sim.water?.depth(x, z) ?? 0, level: s?.level ?? w.map.heightAt(x, z), flow: s?.flow ?? null };
}

/** Where the boat's hull sits: on the water at its heave, or on the ground where it's run aground. */
export function boatY(w: DriveWorld, c: CarState, draft: number): number {
  const { depth, level } = waterAt(w, c.x, c.z);
  const ground = w.map.heightAt(c.x, c.z);
  return afloat(depth, draft) ? level + (c.float?.heave ?? -draft / 2) : Math.max(ground, level - draft);
}

/**
 * Whether the boat can't go to (x, z): too shallow for its draft (it runs aground at the shore, as
 * a car stops at deep water).
 */
export const aground = (w: DriveWorld, x: number, z: number, draft: number): boolean => !afloat(waterAt(w, x, z).depth, draft);

/** Rowing this tick (B36): stamina spent while the oars pull, and the share of top speed left. */
export function row(w: DriveWorld, r: Ride, pulling: boolean, dt: number): number {
  const s = w.stamina;
  const k = rowing(s.get(), pulling, r.h.row ?? 0, dt);
  if (k.cost > 0) s.spend(k.cost);
  return k.top;
}

/**
 * Every boat's hull on the swell, and the ones left unmoored drifting with the current (or the wind)
 * while they're afloat. A drifting boat's collider follows it once a second.
 */
export function boatsTick(w: DriveWorld, ctx: SimContext, t: number, waves: number, turn: number): void {
  const rules = w.content.balance.vehicles.water;
  for (const uid of w.cars.keys()) {
    const r = rideOf(w, uid);
    if (!r || !isBoat(r.h)) continue;
    const draft = r.h.draft ?? 0;
    const c = r.c;
    c.float ??= restingFloat(draft);
    floatStep(c.float, draft, swell(t + uid, rules.roll, waves, uid === w.driving ? turn : 0), rules.settle, ctx.dt);
    if (uid === w.driving || r.veh.moored) continue;
    const here = waterAt(w, c.x, c.z);
    if (!afloat(here.depth, draft)) continue;
    const d = driftOf(here.flow, rules.wind, rules.drift);
    const nx = c.x + d.x * ctx.dt,
      nz = c.z + d.z * ctx.dt;
    if (aground(w, nx, nz, draft)) continue;
    c.x = nx;
    c.z = nz;
    r.veh.at = { x: c.x, z: c.z, rot: c.heading };
    if (w.sim.tick % 20 === 0 && c.box >= 0) {
      unpark(w, c);
      park(w, c, r.h);
    }
  }
}

/** A place on land beside the boat to step out to, if any (a pier counts); null out on open water. */
export function landing(w: DriveWorld, r: Ride, free: (x: number, z: number) => boolean): { x: number; z: number } | null {
  const s = Math.sin(r.c.heading),
    co = Math.cos(r.c.heading);
  const wade = w.sim.water?.wade ?? 0.5;
  for (const reach of [0.9, 1.6])
    for (const [ax, az] of [
      [-(r.h.width / 2 + reach), 0],
      [r.h.width / 2 + reach, 0],
      [0, r.h.length / 2 + reach],
      [0, -(r.h.length / 2 + reach)],
    ] as const) {
      const x = r.c.x + co * ax + s * az,
        z = r.c.z - s * ax + co * az;
      if (((w.sim.water?.pier(x, z) ?? false) || (w.sim.water?.depth(x, z) ?? 0) < wade) && free(x, z)) return { x, z };
    }
  return null;
}

/** Tied up when it's left within reach of a mooring (it won't drift, and nothing batters it at night). */
export function moor(w: DriveWorld, r: Ride): void {
  const rules = w.content.balance.vehicles.water;
  r.veh.moored = !!mooringAt(rules.moorings, r.c.x, r.c.z, rules.moor);
}

/** Where a boat without a place waits: at the first launch spot, side by side along the shore. */
export function launchSpot(w: DriveWorld, i: number, launch?: string): { x: number; z: number; rot: number } | null {
  const list = w.content.balance.vehicles.water.launches;
  const l = list.find((x) => x.id === launch) ?? list[0];
  if (!l) return null;
  const side = i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1);
  return { x: l.x + Math.cos(l.rot) * side * 2.6, z: l.z - Math.sin(l.rot) * side * 2.6, rot: l.rot };
}
