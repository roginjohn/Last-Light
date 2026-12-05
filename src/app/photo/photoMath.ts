/**
 * Photo mode's numbers (B54, mockup 21): the sliders' ranges, panning the free camera, and the shot's
 * file name. Pure, so the tests pin them.
 */
export const PHOTO = {
  /** Camera distance at zoom 0 and 1 (m): wider and closer than play allows. */
  far: 60,
  near: 5,
  /** Camera elevation at tilt 0 and 1 (degrees). */
  low: 15,
  high: 85,
  /** How far the free camera may wander from Rook (m): the tiles around him stay loaded. */
  roam: 40,
  /** Free camera speed (m/s at 16.5 m away; it scales with the distance). */
  speed: 14,
  /** Turning with Q/R (radians a second held). */
  turn: 1.6,
} as const;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const zoomToDistance = (zoom: number): number => PHOTO.far - clamp01(zoom) * (PHOTO.far - PHOTO.near);
export const distanceToZoom = (d: number): number => clamp01((PHOTO.far - d) / (PHOTO.far - PHOTO.near));
export const tiltToPitch = (tilt: number): number => PHOTO.low + clamp01(tilt) * (PHOTO.high - PHOTO.low);
export const pitchToTilt = (p: number): number => clamp01((p - PHOTO.low) / (PHOTO.high - PHOTO.low));

/**
 * The free camera's focus after a move: `axis` is screen space (x right, y up) like the stick, turned
 * by the camera's yaw, so up is always away from the camera; kept within `PHOTO.roam` of `anchor`.
 */
export function panFocus(
  focus: { x: number; z: number },
  axis: { x: number; y: number },
  yaw: number,
  metres: number,
  anchor: { x: number; z: number } | null,
): { x: number; z: number } {
  // The rig's right (cos yaw, −sin yaw) and forward, away from the camera (−sin yaw, −cos yaw).
  let x = focus.x + (Math.cos(yaw) * axis.x - Math.sin(yaw) * axis.y) * metres;
  let z = focus.z + (-Math.sin(yaw) * axis.x - Math.cos(yaw) * axis.y) * metres;
  if (anchor) {
    const dx = x - anchor.x,
      dz = z - anchor.z,
      d = Math.hypot(dx, dz);
    if (d > PHOTO.roam) {
      x = anchor.x + (dx / d) * PHOTO.roam;
      z = anchor.z + (dz / d) * PHOTO.roam;
    }
  }
  return { x, z };
}

/** The PNG's name: `last-light-<map>-day-<n>-<yyyy-mm-dd>-<hhmmss>.png`, in local time. */
export function shotName(map: string, day: number | null, at: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const date = `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
  const time = `${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
  const slug =
    map
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'map';
  return `last-light-${slug}${day !== null ? `-day-${day}` : ''}-${date}-${time}.png`;
}

/** Rook's poses: a clip and the moment in it (0..1) that reads best as a still. */
export const POSES: readonly { id: string; clip: string; at: number }[] = [
  { id: 'game', clip: '', at: 0 },
  { id: 'stand', clip: 'rook-idle', at: 0.2 },
  { id: 'run', clip: 'rook-run', at: 0.3 },
  { id: 'crouch', clip: 'rook-crouch-idle', at: 0.3 },
  { id: 'swing', clip: 'rook-swing', at: 0.5 },
  { id: 'pry', clip: 'rook-pry', at: 0.5 },
  { id: 'hammer', clip: 'rook-build', at: 0.35 },
  { id: 'roll', clip: 'rook-dodge', at: 0.4 },
];
