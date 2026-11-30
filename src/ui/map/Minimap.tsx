import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { EN_MAP } from '../strings/enMap';
import { bearing, drawMap, toScreen, type MapCamera } from './draw';
import type { MapView } from './types';
import './map.css';

/** Metres from Rook to the minimap's rim. */
const RANGE = 60;
const LAYERS = { places: true, masts: true, live: true };

/**
 * The HUD minimap (B32): what's around Rook, turned with the camera so up on it is up on screen.
 * A waypoint out of range shows as an arrow on the rim, with its distance underneath. Tap: the map.
 */
export function Minimap({ v, phone, open }: { v: MapView; phone: boolean; open(): void }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const px = phone ? 84 : 132;
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(px * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cam: MapCamera = { cx: v.rook.x, cz: v.rook.z, scale: px / 2 / RANGE, up: v.yaw, w: px, h: px };
    g.save();
    g.beginPath();
    g.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
    g.clip();
    drawMap(g, v, cam, LAYERS, false);
    g.restore();
    const w = v.waypoint;
    if (w && Math.hypot(w.x - v.rook.x, w.z - v.rook.z) > RANGE * 0.92) {
      // Off the edge: an arrow on the rim pointing at it.
      const [sx, sy] = toScreen(cam, w.x, w.z);
      const a = Math.atan2(sy - px / 2, sx - px / 2);
      const r = px / 2 - 7;
      g.save();
      g.translate(px / 2 + Math.cos(a) * r, px / 2 + Math.sin(a) * r);
      g.rotate(a);
      g.fillStyle = '#E8761C';
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(6, 0);
      g.lineTo(-5, -5);
      g.lineTo(-5, 5);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
  });
  return (
    <button type="button" class="ll-minimap" data-ui-control aria-label={EN_MAP.minimap} onClick={open}>
      <canvas ref={canvas} />
      {v.waypoint && <span>{EN_MAP.waypointAt(bearing(v.rook, v.waypoint))}</span>}
    </button>
  );
}
