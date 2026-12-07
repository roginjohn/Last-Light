import type { MapPin, MapView } from './types';

/**
 * How the map is looked at: the world point at the canvas centre, pixels per metre, and `up`, the
 * world heading shown as screen-up (π = north up; the minimap turns with the camera's yaw). Headings
 * use the sim's convention: heading h points along (sin h, cos h).
 */
export interface MapCamera {
  cx: number;
  cz: number;
  scale: number;
  up: number;
  w: number;
  h: number;
}

export interface Layers {
  places: boolean;
  masts: boolean;
  live: boolean;
}

/**
 * Drawn over the ground and fog, under the pins, lowest `z` first: the grid's night overlay (B46,
 * z 0) and the tides (B47, z 1) register theirs from their own chunks.
 */
type Overlay = (g: CanvasRenderingContext2D, v: MapView, cam: MapCamera, big: boolean) => void;
const overlays: { o: Overlay; z: number }[] = [];
export const addMapOverlay = (o: Overlay, z: number): void => {
  overlays.push({ o, z });
  overlays.sort((a, b) => a.z - b.z);
};

/** A world point on screen. */
export function toScreen(cam: MapCamera, x: number, z: number): [number, number] {
  const fx = Math.sin(cam.up),
    fz = Math.cos(cam.up);
  const dx = x - cam.cx,
    dz = z - cam.cz;
  return [cam.w / 2 + (dx * -fz + dz * fx) * cam.scale, cam.h / 2 - (dx * fx + dz * fz) * cam.scale];
}

/** The world point under a screen point. */
export function toWorld(cam: MapCamera, sx: number, sy: number): { x: number; z: number } {
  const fx = Math.sin(cam.up),
    fz = Math.cos(cam.up);
  const a = (sx - cam.w / 2) / cam.scale,
    b = -(sy - cam.h / 2) / cam.scale;
  return { x: cam.cx + a * -fz + b * fx, z: cam.cz + a * fx + b * fz };
}

/** The tile cell under a world point, and whether it's been seen. */
export function cellAt(v: MapView, x: number, z: number): { col: number; row: number; seen: boolean; name: string } | null {
  const b = v.base;
  const col = Math.floor((x - b.origin.x) / b.size),
    row = Math.floor((z - b.origin.z) / b.size);
  if (col < 0 || row < 0 || col >= b.cols || row >= b.rows) return null;
  return { col, row, seen: v.seen[row * b.cols + col] === 1, name: b.tiles[row * b.cols + col]?.name ?? '' };
}

/** Pins shown with these layers: on seen tiles only (home always). */
export function visiblePins(v: MapView, layers: Layers): MapPin[] {
  const out: MapPin[] = [];
  for (const p of v.base.pins) {
    if (p.kind !== 'home' && !cellAt(v, p.x, p.z)?.seen) continue;
    if (p.kind === 'mast' ? layers.masts : p.kind === 'home' || layers.places) out.push(p);
  }
  if (layers.live) out.push(...v.live);
  return out;
}

/** The pin within `reach` pixels of a screen point, nearest first. */
export function pinAt(cam: MapCamera, pins: readonly MapPin[], sx: number, sy: number, reach: number): MapPin | null {
  let best: MapPin | null = null,
    bestD = reach;
  for (const p of pins) {
    const [px, py] = toScreen(cam, p.x, p.z);
    const d = Math.hypot(px - sx, py - sy);
    if (d <= bestD) [best, bestD] = [p, d];
  }
  return best;
}

const PIN_COLOUR: Record<MapPin['kind'], string> = {
  home: '#E8761C',
  mast: '#C23B32',
  tower: '#5E6A72',
  sign: '#E8761C',
  light: '#B9473E',
  place: '#6E5A44',
  drop: '#2E8BC0',
  scout: '#8C5A3C',
  vehicle: '#3F5B52',
  outpost: '#D9772B',
  horde: '#7A2E2A',
  stash: '#C9A227',
};
const FOG = '#DDD6C6';

/** Distance and compass direction from one point to another, e.g. "140 m NE". */
export function bearing(from: { x: number; z: number }, to: { x: number; z: number }): string {
  const dx = to.x - from.x,
    dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 5) return 'here';
  // North is −z; compass angle clockwise from north.
  const a = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return `${Math.round(d / 10) * 10} m ${names[Math.round(((a + 360) % 360) / 45) % 8]}`;
}

function poly(g: CanvasRenderingContext2D, cam: MapCamera, pts: [number, number][]): void {
  g.beginPath();
  pts.forEach(([x, z], i) => {
    const [sx, sy] = toScreen(cam, x, z);
    if (i) g.lineTo(sx, sy);
    else g.moveTo(sx, sy);
  });
  g.closePath();
}

function tileCorners(v: MapView, col: number, row: number): [number, number][] {
  const b = v.base,
    x = b.origin.x + col * b.size,
    z = b.origin.z + row * b.size;
  return [
    [x, z],
    [x + b.size, z],
    [x + b.size, z + b.size],
    [x, z + b.size],
  ];
}

/** Whether a tile can show on screen (a circle round the view; the minimap draws a few, not 144). */
function inView(v: MapView, cam: MapCamera, col: number, row: number): boolean {
  const b = v.base;
  const reach = Math.hypot(cam.w, cam.h) / 2 / cam.scale + b.size;
  return Math.hypot(b.origin.x + (col + 0.5) * b.size - cam.cx, b.origin.z + (row + 0.5) * b.size - cam.cz) < reach;
}

/** The sea, marshes and floods (B33) with their islands, then lakes with theirs. */
function drawWater(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera): void {
  const b = v.base;
  g.fillStyle = g.strokeStyle = '#8DB8D6';
  for (const r of b.regions) {
    poly(
      g,
      cam,
      r.points.map((p) => [p.x, p.z]),
    );
    g.fill();
  }
  g.fillStyle = b.tiles[0]?.color ?? '#CFDDAA';
  for (const r of b.regions)
    for (const i of r.islands) {
      g.fillStyle = '#D9CFA6';
      poly(
        g,
        cam,
        i.points.map((p) => [p.x, p.z]),
      );
      g.fill();
    }
  g.fillStyle = g.strokeStyle = '#8DB8D6';
  for (const l of b.lakes) {
    const pts: [number, number][] = [];
    const r = (l.rot * Math.PI) / 180;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const ex = Math.cos(a) * l.rx,
        ez = Math.sin(a) * l.rz;
      pts.push([l.x + ex * Math.cos(r) - ez * Math.sin(r), l.z + ex * Math.sin(r) + ez * Math.cos(r)]);
    }
    poly(g, cam, pts);
    g.fill();
    g.fillStyle = '#D9CFA6';
    for (const i of l.islands) {
      g.beginPath();
      const [sx, sy] = toScreen(cam, i.x, i.z);
      g.arc(sx, sy, Math.max(1.5, i.r * cam.scale), 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#8DB8D6';
  }
}

function drawGround(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera): void {
  const b = v.base;
  for (let row = 0; row < b.rows; row++)
    for (let col = 0; col < b.cols; col++) {
      if (!inView(v, cam, col, row)) continue;
      g.fillStyle = b.tiles[row * b.cols + col]?.color ?? '#CFDDAA';
      poly(g, cam, tileCorners(v, col, row));
      g.fill();
    }
  drawWater(g, v, cam);
  g.lineCap = g.lineJoin = 'round';
  for (const river of b.rivers) {
    g.lineWidth = Math.max(2, river.width * cam.scale);
    g.beginPath();
    river.points.forEach((p, i) => {
      const [sx, sy] = toScreen(cam, p.x, p.z);
      if (i) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.stroke();
  }
  // Roads as their centre lines (B64: some curve), square at the ends like the strips they are.
  g.strokeStyle = '#8E8577';
  g.lineCap = 'butt';
  for (const r of b.roads) {
    g.lineWidth = r.width * cam.scale;
    g.beginPath();
    r.points.forEach((p, i) => {
      const [sx, sy] = toScreen(cam, p.x, p.z);
      if (i) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.stroke();
  }
}

/** Unseen tiles under a haze with a question mark (mockup 05). */
function drawFog(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera, marks: boolean): void {
  const b = v.base;
  g.fillStyle = FOG;
  g.strokeStyle = 'rgba(120,110,95,.35)';
  g.lineWidth = 1;
  for (let row = 0; row < b.rows; row++)
    for (let col = 0; col < b.cols; col++) {
      if (v.seen[row * b.cols + col] || !inView(v, cam, col, row)) continue;
      poly(g, cam, tileCorners(v, col, row));
      g.fill();
      g.stroke();
      if (!marks) continue;
      const [sx, sy] = toScreen(cam, b.origin.x + (col + 0.5) * b.size, b.origin.z + (row + 0.5) * b.size);
      g.fillStyle = 'rgba(120,110,95,.55)';
      g.fillText('?', sx, sy);
      g.fillStyle = FOG;
    }
}

function drawPin(g: CanvasRenderingContext2D, cam: MapCamera, p: MapPin, labels: boolean, r: number): void {
  const [sx, sy] = toScreen(cam, p.x, p.z);
  g.fillStyle = PIN_COLOUR[p.kind];
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  if (p.kind === 'place') g.rect(sx - r * 0.8, sy - r * 0.8, r * 1.6, r * 1.6);
  else g.arc(sx, sy, p.kind === 'home' ? r * 1.3 : r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  if (!labels) return;
  g.fillStyle = '#2B2723';
  g.fillText(p.name, sx, sy - r - 9);
}

/** Rook: an arrow pointing where he faces. */
function drawRook(g: CanvasRenderingContext2D, cam: MapCamera, v: MapView, r: number): void {
  const [sx, sy] = toScreen(cam, v.rook.x, v.rook.z);
  const a = v.rook.heading - cam.up; // screen angle, clockwise from up
  g.save();
  g.translate(sx, sy);
  g.rotate(-a);
  g.fillStyle = '#E8761C';
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, -r * 1.4);
  g.lineTo(r, r);
  g.lineTo(0, r * 0.45);
  g.lineTo(-r, r);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawWaypoint(g: CanvasRenderingContext2D, cam: MapCamera, at: { x: number; z: number }, r: number): void {
  const [sx, sy] = toScreen(cam, at.x, at.z);
  g.strokeStyle = '#E8761C';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(sx, sy, r, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.moveTo(sx, sy - r * 1.8);
  g.lineTo(sx, sy + r * 1.8);
  g.moveTo(sx - r * 1.8, sy);
  g.lineTo(sx + r * 1.8, sy);
  g.stroke();
}

/**
 * Draws the map (B32): ground by kit, water, roads, then fog over unseen tiles, pins on seen ones,
 * the waypoint and Rook. `big` is the Map tab (labels and question marks); the minimap leaves them out.
 */
export function drawMap(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera, layers: Layers, big: boolean): void {
  g.clearRect(0, 0, cam.w, cam.h);
  g.fillStyle = '#EFE9DC';
  g.fillRect(0, 0, cam.w, cam.h);
  g.font = big ? '600 13px system-ui, sans-serif' : '600 10px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  drawGround(g, v, cam);
  drawFog(g, v, cam, big);
  for (const { o } of overlays) o(g, v, cam, big);
  const pins = visiblePins(v, layers);
  for (const p of pins) drawPin(g, cam, p, big, big ? 7 : 4);
  if (v.waypoint) drawWaypoint(g, cam, v.waypoint, big ? 8 : 5);
  drawRook(g, cam, v, big ? 8 : 6);
}
