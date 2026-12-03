import { cellAt, toScreen, type MapCamera } from './draw';
import type { MapView } from './types';

/**
 * The grid on the map (B46, mockup 29). At dusk and night the map goes dark and lit zones glow
 * through it: a warm wash over each lit zone, a bright dot for every streetlight, live lines drawn
 * in light. You can see the lights from far off, even over tiles not yet explored. Day or night,
 * substations and lines show on tiles Rook has seen: repaired ones solid, broken ones red.
 * It loads with the grid's chunk and registers itself with `setMapOverlay`.
 */
export function drawGridOverlay(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera, big: boolean): void {
  if (v.night) {
    g.fillStyle = 'rgba(14,18,34,.62)';
    g.fillRect(0, 0, cam.w, cam.h);
  }
  const grid = v.grid;
  if (!grid) return;
  g.save();
  if (v.night) drawGlow(g, grid, cam, big);
  g.globalCompositeOperation = 'source-over';
  const seen = (x: number, z: number) => cellAt(v, x, z)?.seen ?? false;
  drawLines(g, grid, cam, big, !!v.night, seen);
  drawSubstations(g, grid, cam, big, !!v.night, seen);
  g.restore();
}

type GridView = NonNullable<MapView['grid']>;

/** A warm wash over each lit zone and a halo for every lit streetlight. */
function drawGlow(g: CanvasRenderingContext2D, grid: GridView, cam: MapCamera, big: boolean): void {
  g.globalCompositeOperation = 'lighter';
  for (const zn of grid.zones) {
    if (!zn.lit) continue;
    const [x0, z0, x1, z1] = zn.area;
    const [cx, cy] = toScreen(cam, (x0 + x1) / 2, (z0 + z1) / 2);
    const r = Math.max(4, (Math.hypot(x1 - x0, z1 - z0) / 2) * cam.scale);
    const wash = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    wash.addColorStop(0, 'rgba(255,196,110,.5)');
    wash.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = wash;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }
  const h = (big ? 3 : 2) * 3.5;
  for (const l of grid.lamps) {
    const [sx, sy] = toScreen(cam, l.x, l.z);
    if (sx < -h || sy < -h || sx > cam.w + h || sy > cam.h + h) continue;
    const halo = g.createRadialGradient(sx, sy, 0, sx, sy, h);
    halo.addColorStop(0, 'rgba(255,236,180,.95)');
    halo.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = halo;
    g.fillRect(sx - h, sy - h, h * 2, h * 2);
  }
}

/** Live lines in light (at night wherever they run); the rest only where Rook has been: grey, or red and dashed while down. */
function drawLines(
  g: CanvasRenderingContext2D,
  grid: GridView,
  cam: MapCamera,
  big: boolean,
  night: boolean,
  seen: (x: number, z: number) => boolean,
): void {
  g.lineCap = 'round';
  g.lineWidth = big ? 2.5 : 1.5;
  for (const line of grid.lines) {
    if (!(night && line.live) && !line.points.some((p) => seen(p.x, p.z))) continue;
    g.strokeStyle = line.live ? (night ? 'rgba(255,214,120,.95)' : '#C9961E') : line.up ? 'rgba(120,120,120,.8)' : 'rgba(196,58,44,.85)';
    g.setLineDash(line.up ? [] : [5, 4]);
    g.beginPath();
    line.points.forEach((p, i) => {
      const [sx, sy] = toScreen(cam, p.x, p.z);
      if (i) g.lineTo(sx, sy);
      else g.moveTo(sx, sy);
    });
    g.stroke();
  }
  g.setLineDash([]);
}

/** Substations: yellow with a bolt once repaired, red with a cross while broken. */
function drawSubstations(
  g: CanvasRenderingContext2D,
  grid: GridView,
  cam: MapCamera,
  big: boolean,
  night: boolean,
  seen: (x: number, z: number) => boolean,
): void {
  const r = big ? 6 : 4;
  for (const s of grid.substations) {
    if (!seen(s.x, s.z) && !(night && s.up)) continue;
    const [sx, sy] = toScreen(cam, s.x, s.z);
    g.fillStyle = s.up ? '#F2C14E' : '#C43A2C';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.rect(sx - r, sy - r, r * 2, r * 2);
    g.fill();
    g.stroke();
    g.strokeStyle = '#2B2723';
    g.lineWidth = 1.5;
    g.beginPath();
    if (s.up) {
      g.moveTo(sx + r * 0.2, sy - r * 0.7);
      g.lineTo(sx - r * 0.35, sy + r * 0.1);
      g.lineTo(sx + r * 0.35, sy - r * 0.1);
      g.lineTo(sx - r * 0.2, sy + r * 0.7);
    } else {
      g.moveTo(sx - r * 0.5, sy - r * 0.5);
      g.lineTo(sx + r * 0.5, sy + r * 0.5);
      g.moveTo(sx + r * 0.5, sy - r * 0.5);
      g.lineTo(sx - r * 0.5, sy + r * 0.5);
    }
    g.stroke();
  }
}
