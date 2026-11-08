export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Interpolates angles (radians) along the shortest arc. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Frame-rate-independent exponential smoothing factor for a given half-life (seconds). */
export const damp = (halfLife: number, dt: number): number => 1 - Math.pow(0.5, dt / halfLife);
