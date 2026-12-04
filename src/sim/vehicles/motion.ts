import type { SimContext } from '../simulation';
import { floats, row, waterAt } from './boats';
import { frontSlot, unarmored, wear } from './contact';
import { controlsFor, forwardSpeed, fuelUsed, stepCar, type DriveInput, type Surface } from './handling';
import { isBoat, rideOf, type DriveWorld, type Ride } from './world';

/** The driver's input, held between commands: the horn, lights and sail are presses, used once. */
export interface HeldInput extends DriveInput {
  horn: boolean;
  lights: boolean;
  /** Raise or lower the sail (B49). */
  sail: boolean;
}

/**
 * Under sail (B49): the share of the sail's speed the wind gives on this heading, from a third
 * into the wind to all of it with the wind behind. `wind` is where it blows toward (0 = +z).
 */
export function windShare(heading: number, wind: number): number {
  return 0.3 + 0.35 * (1 + Math.cos(heading - wind));
}

/** The ground under it: off the road it tops out lower (all-terrain wheels help), shallow water slows it. */
function surfaceAt(w: DriveWorld, r: Ride): Surface {
  const { c, veh, def, h } = r;
  const wheels = def.slots.find((s) => s.kind === 'wheels');
  const tyres = wheels ? veh.parts[wheels.id] : undefined;
  const quality = tyres && w.content.items.has(tyres.item) ? (w.content.items.get(tyres.item).part?.quality ?? 1) : 1;
  const offRoad = w.map.roadDistance(c.x, c.z) > 0.5;
  const wade = (w.sim.water?.depth(c.x, c.z) ?? 0) >= (w.sim.water?.wade ?? Infinity);
  return {
    top: (offRoad ? Math.min(1, h.offroad + (quality >= 3 ? 0.25 : 0)) : 1) * (wade ? 0.3 : 1),
    grip: offRoad ? 0.8 : 1,
  };
}

/**
 * The driven vehicle's tick (B35): the wheel and pedals from the stick, the ground, the world, fuel
 * and wear, its trailer, its engine noise, the horn and the headlights.
 */
export function driveTick(w: DriveWorld, ctx: SimContext, uid: number, input: HeldInput, time: number): boolean {
  const r = rideOf(w, uid);
  const stats = w.statsOf(uid);
  if (!r || !stats) return false;
  const { c, veh, h } = r;
  if (input.sail && isBoat(h) && stats.sail > 0) {
    c.sail = !c.sail;
    w.bump();
  }
  input.sail = false;
  // Under sail (B49) it's silent and burns nothing, at the wind's pace; otherwise the engine (or oars).
  const sailing = !!c.sail && stats.sail > 0;
  const needsFuel = stats.fuel > 0 && !sailing;
  const top = (sailing ? stats.sail * windShare(c.heading, w.content.balance.vehicles.water.wind) : stats.speed) / 3.6;
  const towing = veh.tow !== undefined && w.cars.has(veh.tow);
  const ctl = controlsFor(c, input, h);
  if (needsFuel && veh.fuel <= 0) ctl.throttle = 0;
  const px = c.x,
    pz = c.z;
  // A boat (B36) is rowed: the oars pull on Rook's stamina, and tired it crawls.
  const surface = isBoat(h) ? { top: sailing ? 1 : row(w, r, ctl.throttle !== 0, ctx.dt), grip: 1 } : surfaceAt(w, r);
  stepCar(c, ctl, h, top, h.accel * (towing ? w.rules.towAccel : 1), surface, ctx.dt);
  collide(w, ctx, r, px, pz);
  spend(w, ctx, r, needsFuel ? stats.fuel : 0, Math.hypot(c.x - px, c.z - pz), towing);
  if (towing) follow(w, r);
  sounds(w, ctx, r, top, sailing ? 0 : stats.noise, needsFuel && veh.fuel > 0, input, time);
  if (input.lights && stats.light > 0) {
    c.lights = !c.lights;
    w.bump();
  }
  input.lights = false;
  return true;
}

/** The parts that wear with distance: what drives it (a boat's hull and oars, B36). */
const WEARS = new Set(['engine', 'wheels', 'drive', 'hull', 'oars']);

/** Fuel burned and the engine, wheels and chain worn over `moved` metres. */
function spend(w: DriveWorld, ctx: SimContext, r: Ride, rate: number, moved: number, towing: boolean): void {
  const { veh, def } = r;
  if (rate > 0 && veh.fuel > 0) {
    veh.fuel = Math.max(0, veh.fuel - fuelUsed(moved, rate, w.rules.idle, ctx.dt, towing ? w.rules.towFuel : 1));
    if (veh.fuel === 0) ctx.events.emit('vehicle/empty', { uid: veh.uid, name: veh.name });
  }
  for (const s of def.slots) if (WEARS.has(s.kind) && wear(veh, def, s.id, (w.rules.wearPerKm * moved) / 1000)) w.broke(ctx, veh, s.id);
}

/** The body against the world: it slides along walls and stops at deep water; a hard knock wears the front. */
function collide(w: DriveWorld, ctx: SimContext, r: Ride, px: number, pz: number): void {
  const { c, veh, def, h } = r;
  const fx = Math.sin(c.heading),
    fz = Math.cos(c.heading);
  const rad = h.width / 2;
  const reach = Math.max(0, h.length / 2 - rad);
  const out = { x: 0, z: 0 };
  let nx = 0,
    nz = 0;
  for (const k of reach > 0.05 ? [-1, 0, 1] : [0]) {
    const cx = c.x + fx * reach * k,
      cz = c.z + fz * reach * k;
    if (!w.sim.collision.resolve(cx, cz, rad, out, true)) continue;
    c.x += out.x - cx;
    c.z += out.z - cz;
    nx += out.x - cx;
    nz += out.z - cz;
  }
  const deep = blocked(w, r, px, pz);
  if (deep) [c.x, c.z, nx, nz] = [px, pz, -c.vx, -c.vz];
  const n = Math.hypot(nx, nz);
  if (n < 1e-6) return;
  const into = (c.vx * nx + c.vz * nz) / n;
  if (into >= 0) return;
  c.vx -= (nx / n) * into;
  c.vz -= (nz / n) * into;
  if (deep) c.vx = c.vz = 0;
  if (-into < w.rules.crashMin) return;
  const slot = frontSlot(veh, def);
  if (slot && wear(veh, def, slot, (-into - w.rules.crashMin) * w.rules.wearPerHit * unarmored(w, c.uid))) w.broke(ctx, veh, slot);
  ctx.events.emit('vehicle/crashed', { uid: c.uid, impact: -into });
}

/**
 * Whether the way it's going is closed by water: a car stops at swim-depth water ahead; a boat
 * (B36) runs aground where it's shallower than its draft (it may always go toward deeper water), and
 * stops at the sea's edge unless it's made for the sea (B37; caught out by a storm, it may head for the shore).
 */
function blocked(w: DriveWorld, r: Ride, px: number, pz: number): boolean {
  const { c, h } = r;
  const dir = isBoat(h) && forwardSpeed(c) < 0 ? -1 : 1;
  const bx = c.x + Math.sin(c.heading) * (h.length / 2) * dir,
    bz = c.z + Math.cos(c.heading) * (h.length / 2) * dir;
  if (!isBoat(h)) return (w.sim.water?.depth(bx, bz) ?? 0) >= (w.sim.water?.swim ?? Infinity);
  const ox = px + bx - c.x,
    oz = pz + bz - c.z;
  if (floats(w, h, bx, bz)) return false;
  if (floats(w, h, ox, oz)) return true;
  // Caught where it can't be (aground, or a rowboat when the storm came): only toward the way out,
  // deeper off a shoal, shallower (toward the shore) off a rough sea.
  const now = waterAt(w, bx, bz).depth,
    was = waterAt(w, ox, oz).depth;
  return now < (h.draft ?? 0) ? now < was : now > was;
}

/** The trailer follows its hitch at a fixed distance (a rope-follow trailer). */
function follow(w: DriveWorld, r: Ride): void {
  const t = r.veh.tow !== undefined ? rideOf(w, r.veh.tow) : null;
  if (!t) return;
  const hx = r.c.x - Math.sin(r.c.heading) * (r.h.length / 2 + 0.3),
    hz = r.c.z - Math.cos(r.c.heading) * (r.h.length / 2 + 0.3);
  const dx = t.c.x - hx,
    dz = t.c.z - hz;
  const d = Math.hypot(dx, dz) || 1;
  const L = t.h.length / 2 + 0.6;
  t.c.x = hx + (dx / d) * L;
  t.c.z = hz + (dz / d) * L;
  t.c.heading = Math.atan2(-dx, -dz);
}

/** A running engine is heard (louder the faster it goes); the horn is a lure, now and then. */
function sounds(w: DriveWorld, ctx: SimContext, r: Ride, top: number, loud: number, running: boolean, input: HeldInput, t: number): void {
  const { c } = r;
  const at = w.timers;
  if (running && loud > 0 && t >= at.noise) {
    at.noise = t + w.rules.noiseEvery;
    const k = w.rules.idleNoise + (1 - w.rules.idleNoise) * Math.min(1, Math.abs(forwardSpeed(c)) / Math.max(1, top));
    w.noise.emit(c.x, c.z, loud * k, t, true);
  }
  if (input.horn && loud > 0 && t - at.horn >= w.rules.hornEvery) {
    at.horn = t;
    w.noise.emit(c.x, c.z, w.rules.horn, t, true);
    ctx.events.emit('vehicle/horn', { x: c.x, z: c.z });
  }
  input.horn = false;
}
