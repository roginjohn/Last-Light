import { toScreen, type MapCamera } from './draw';
import type { MapView } from './types';

type TidesView = NonNullable<MapView['tides']>;
type TideView = TidesView['tides'][number];

/**
 * Horde tides on the map (B47, mockup 29). Each spotted tide is a red mass with its size
 * ("~140"), and the way it's walking: a red dotted path toward home or across the map, a green
 * dashed one once a lure has steered it. Lures sounding show where they are; a blown bridge is a
 * red cross. It loads with the tides' chunk and registers itself with `addMapOverlay`.
 */
export function drawTidesOverlay(g: CanvasRenderingContext2D, v: MapView, cam: MapCamera, big: boolean): void {
  const t = v.tides;
  if (!t) return;
  g.save();
  g.lineCap = 'round';
  for (const tide of t.tides) drawPath(g, tide, cam, big);
  for (const tide of t.tides) drawTide(g, tide, cam, big);
  for (const l of t.lures) drawLure(g, l, cam, big);
  for (const b of t.bridges) if (b.blown) drawBlown(g, b, cam, big);
  g.restore();
}

function drawPath(g: CanvasRenderingContext2D, tide: TideView, cam: MapCamera, big: boolean): void {
  if (tide.path.length < 2) return;
  const steered = tide.goal === 'lure';
  g.strokeStyle = steered ? 'rgba(46,140,74,.95)' : 'rgba(196,58,44,.9)';
  g.lineWidth = big ? 3 : 2;
  g.setLineDash(steered ? [8, 5] : [2, 5]);
  g.beginPath();
  tide.path.forEach((p, i) => {
    const [sx, sy] = toScreen(cam, p.x, p.z);
    if (i) g.lineTo(sx, sy);
    else g.moveTo(sx, sy);
  });
  g.stroke();
  g.setLineDash([]);
  // An arrowhead at the end: where it's going.
  const a = tide.path[tide.path.length - 2],
    b = tide.path[tide.path.length - 1];
  if (!a || !b) return;
  const [ax, ay] = toScreen(cam, a.x, a.z),
    [bx, by] = toScreen(cam, b.x, b.z);
  const ang = Math.atan2(by - ay, bx - ax),
    h = big ? 8 : 5;
  g.fillStyle = g.strokeStyle;
  g.beginPath();
  g.moveTo(bx, by);
  g.lineTo(bx - Math.cos(ang - 0.5) * h, by - Math.sin(ang - 0.5) * h);
  g.lineTo(bx - Math.cos(ang + 0.5) * h, by - Math.sin(ang + 0.5) * h);
  g.fill();
}

function drawTide(g: CanvasRenderingContext2D, tide: TideView, cam: MapCamera, big: boolean): void {
  const [sx, sy] = toScreen(cam, tide.x, tide.z);
  const r = Math.max(big ? 9 : 5, (10 + tide.size / 12) * cam.scale);
  const fill = g.createRadialGradient(sx, sy, 0, sx, sy, r);
  fill.addColorStop(0, 'rgba(160,40,32,.85)');
  fill.addColorStop(1, 'rgba(196,58,44,.15)');
  g.fillStyle = fill;
  g.beginPath();
  g.arc(sx, sy, r, 0, Math.PI * 2);
  g.fill();
  // A speckle of heads.
  g.fillStyle = 'rgba(40,20,16,.75)';
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      d = r * 0.55 * ((i % 3) / 3 + 0.25);
    g.fillRect(sx + Math.cos(a) * d - 1, sy + Math.sin(a) * d - 1, 2, 2);
  }
  if (!big) return;
  g.font = '700 12px system-ui, sans-serif';
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.fillStyle = '#A3261C';
  const label = `Horde tide · ~${tide.size}`;
  g.strokeText(label, sx, sy - r - 9);
  g.fillText(label, sx, sy - r - 9);
}

function drawLure(g: CanvasRenderingContext2D, l: TidesView['lures'][number], cam: MapCamera, big: boolean): void {
  const [sx, sy] = toScreen(cam, l.x, l.z);
  const r = big ? 5 : 3;
  g.fillStyle = '#2E8C4A';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(sx, sy, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(46,140,74,.8)';
  for (const k of [1.9, 2.8]) {
    g.beginPath();
    g.arc(sx, sy, r * k, -0.9, 0.9);
    g.stroke();
    g.beginPath();
    g.arc(sx, sy, r * k, Math.PI - 0.9, Math.PI + 0.9);
    g.stroke();
  }
}

function drawBlown(g: CanvasRenderingContext2D, b: { x: number; z: number }, cam: MapCamera, big: boolean): void {
  const [sx, sy] = toScreen(cam, b.x, b.z);
  const r = big ? 7 : 4;
  g.strokeStyle = '#C43A2C';
  g.lineWidth = big ? 3 : 2;
  g.beginPath();
  g.moveTo(sx - r, sy - r);
  g.lineTo(sx + r, sy + r);
  g.moveTo(sx + r, sy - r);
  g.lineTo(sx - r, sy + r);
  g.stroke();
}
