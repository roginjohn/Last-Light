/**
 * Pure camera math (BUILD_PLAN.md §5.2), kept free of Three.js objects so it is easy to test.
 */

/** Moves the focus only when the target leaves a circle of `radius` around it (removes jitter). */
export function applyDeadzone(focusX: number, focusZ: number, targetX: number, targetZ: number, radius: number): { x: number; z: number } {
  const dx = targetX - focusX,
    dz = targetZ - focusZ,
    dist = Math.hypot(dx, dz);
  if (dist <= radius) return { x: focusX, z: focusZ };
  const k = (dist - radius) / dist;
  return { x: focusX + dx * k, z: focusZ + dz * k };
}

/** Leads the camera in the direction of motion, capped to `max` metres. */
export function lookAhead(vx: number, vz: number, seconds: number, max: number): { x: number; z: number } {
  const x = vx * seconds,
    z = vz * seconds,
    len = Math.hypot(x, z);
  return len > max ? { x: (x / len) * max, z: (z / len) * max } : { x, z };
}

/** Trauma decays linearly per second and never goes below 0 or above 1. */
export const decayTrauma = (trauma: number, dt: number, perSecond = 1.4): number => Math.min(1, Math.max(0, trauma - perSecond * dt));

/**
 * Smooth shake offset from layered sines (no per-frame random noise, which buzzes).
 * Amplitude follows trauma² so small hits are subtle and big ones punch (game-feel skill).
 */
export function shakeOffset(trauma: number, time: number, maxOffset: number): { x: number; y: number; roll: number } {
  const a = trauma * trauma;
  const n = (f1: number, f2: number, p: number): number => (Math.sin(time * f1 + p) + Math.sin(time * f2 + p * 1.7)) * 0.5;
  return { x: maxOffset * a * n(17.3, 31.1, 0.4), y: maxOffset * a * n(19.7, 27.3, 2.1), roll: 0.035 * a * n(13.1, 23.9, 4.2) };
}

/** Half-height of an orthographic frustum that frames the same area as a perspective camera at `distance`. */
export const orthoHalfHeight = (distance: number, fovDeg: number): number => distance * Math.tan(((fovDeg / 2) * Math.PI) / 180);

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Converts a screen-space move axis (x right, y up) into a world-space XZ direction for a camera at `yaw`. */
export function screenToWorldMove(ax: number, ay: number, yaw: number): { x: number; z: number } {
  if (ax === 0 && ay === 0) return { x: 0, z: 0 };
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw); // forward: away from the camera
  const rx = Math.cos(yaw),
    rz = -Math.sin(yaw); // right
  return { x: rx * ax + fx * ay, z: rz * ax + fz * ay };
}
