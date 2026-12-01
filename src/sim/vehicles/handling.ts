import type { Vehicle } from '../../content/schemas';

export type Handling = NonNullable<Vehicle['handling']>;

/** A vehicle's body on the ground: position, heading (radians, 0 = +z, as Rook's) and world velocity. */
export interface Car {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
}

/** What the driver asks this tick: where to go (world space, length 0..1) and the brake. */
export interface DriveInput {
  mx: number;
  mz: number;
  brake: boolean;
}

/** The pedals and the wheel: throttle −1 (reverse) … 1, steer −1 … 1 (+ turns toward higher heading). */
export interface Controls {
  throttle: number;
  steer: number;
  brake: boolean;
}

/** The ground under it: top speed and grip multipliers (off the road, in shallow water). */
export interface Surface {
  top: number;
  grip: number;
}

/** Beyond this angle (radians) between where it points and where the stick points, it backs up instead. */
const REVERSE_ANGLE = 2.1;
/** It only starts backing up below this forward speed, m/s (faster, it brakes first). */
const REVERSE_BELOW = 1.5;
/** Rolling to a stop with no throttle, m/s². */
const COAST = 1.6;
/** Easing down to a lower top speed (off the road), m/s². */
const OVER = 5;
/** Below this the stick does nothing (a resting thumb). */
const DEAD = 0.15;
/** The handbrake keeps this share of the grip (the back steps out). */
const HANDBRAKE_GRIP = 0.35;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Forward speed along the heading, m/s (negative backing up). */
export function forwardSpeed(c: Car): number {
  return c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading);
}

/**
 * "Point where you want to go" (B35, ADR 0040): the stick's direction is the way to drive and its
 * length the throttle, the same on keys and touch. The wheel turns toward that way; when it points
 * well behind, the vehicle brakes, then backs up turning until the way is ahead (a three-point turn).
 */
export function controlsFor(c: Car, input: DriveInput, h: Handling): Controls {
  const mag = Math.min(1, Math.hypot(input.mx, input.mz));
  if (input.brake) return { throttle: 0, steer: mag > DEAD ? steerToward(c, input, h, false) : 0, brake: true };
  if (mag < DEAD) return { throttle: 0, steer: 0, brake: false };
  const delta = wrap(Math.atan2(input.mx, input.mz) - c.heading);
  const speed = forwardSpeed(c);
  if (Math.abs(delta) > REVERSE_ANGLE) {
    if (speed > REVERSE_BELOW) return { throttle: 0, steer: 0, brake: true };
    return { throttle: -mag, steer: steerToward(c, input, h, true), brake: false };
  }
  // Ease off through a hard turn; full throttle when it points the right way.
  return { throttle: mag * clamp(Math.cos(delta), 0.25, 1), steer: steerToward(c, input, h, false), brake: false };
}

function steerToward(c: Car, input: DriveInput, h: Handling, backwards: boolean): number {
  const delta = wrap(Math.atan2(input.mx, input.mz) - c.heading);
  // Backing up (or still rolling back), the wheel turns the other way so the nose still swings toward
  // the target: a three-point turn that ends driving forward the way the stick points.
  return clamp((backwards || forwardSpeed(c) < -0.1 ? -delta : delta) / h.steer, -1, 1);
}

/**
 * One tick of a vehicle (B35): a kinematic bicycle model with grip. Throttle pushes it along its
 * heading up to `top` (lower off the road), the brake stops it, and coasting rolls it to a halt; the
 * front wheels turn it at speed / wheelbase × tan(steer), so it can't turn standing still and turns
 * wider at a longer wheelbase; sideways slip dies away by its grip (the handbrake lets the tail out).
 */
export function stepCar(c: Car, ctl: Controls, h: Handling, top: number, accel: number, surface: Surface, dt: number): void {
  const cap = top * surface.top;
  let f = forwardSpeed(c);
  const sinH = Math.sin(c.heading),
    cosH = Math.cos(c.heading);
  let side = c.vx * cosH - c.vz * sinH;
  const was = f;
  if (ctl.brake) f = toward(f, 0, h.brake * dt);
  else if (ctl.throttle > 0) f = f < -0.1 ? toward(f, 0, h.brake * ctl.throttle * dt) : f + ctl.throttle * accel * dt;
  else if (ctl.throttle < 0) f = f > 0.1 ? toward(f, 0, h.brake * -ctl.throttle * dt) : f + ctl.throttle * accel * 0.6 * dt;
  else f = toward(f, 0, COAST * dt);
  // Throttle never pushes past the top speed; above it (just left the road) it eases down.
  if (f > cap) f = was <= cap ? cap : Math.max(cap, Math.min(f, was) - OVER * dt);
  f = Math.max(f, -top * h.reverse * surface.top);
  const grip = h.grip * surface.grip * (ctl.brake ? HANDBRAKE_GRIP : 1);
  side *= Math.exp(-grip * dt);
  c.heading = wrap(c.heading + (f / h.wheelbase) * Math.tan(ctl.steer * h.steer) * dt);
  const s2 = Math.sin(c.heading),
    c2 = Math.cos(c.heading);
  c.vx = s2 * f + c2 * side;
  c.vz = c2 * f - s2 * side;
  c.x += c.vx * dt;
  c.z += c.vz * dt;
}

function toward(v: number, target: number, step: number): number {
  return v > target ? Math.max(target, v - step) : Math.min(target, v + step);
}

/**
 * Litres burned (B35): `rate` litres per km over `metres` driven (× `tow` with a trailer), plus
 * `idle` litres an hour over `dt` seconds while the engine runs. A vehicle without a fuel rate (the
 * bicycle) burns nothing.
 */
export function fuelUsed(metres: number, rate: number, idle: number, dt: number, tow = 1): number {
  if (rate <= 0) return 0;
  return (Math.abs(metres) / 1000) * rate * tow + (idle * dt) / 3600;
}

/**
 * How far the fuel left goes (B37, the boat HUD's "~9 min"): km at `rate` litres per km, and
 * minutes at `kmh`. Infinite without a fuel rate (rowed or pedalled); 0 minutes standing still.
 */
export function rangeOf(litres: number, rate: number, kmh: number): { km: number; minutes: number } {
  if (rate <= 0) return { km: Infinity, minutes: Infinity };
  const km = Math.max(0, litres) / rate;
  return { km, minutes: kmh > 0 ? (km / kmh) * 60 : 0 };
}
