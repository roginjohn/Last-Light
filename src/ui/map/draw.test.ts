import { describe, expect, it } from 'vitest';
import { bearing, pinAt, toScreen, toWorld, visiblePins, type MapCamera } from './draw';
import type { MapView } from './types';

const view = (seen: number[]): MapView => ({
  base: {
    cols: 2,
    rows: 1,
    size: 48,
    origin: { x: 0, z: 0 },
    tiles: [
      { name: 'A', color: '#fff' },
      { name: 'B', color: '#fff' },
    ],
    roads: [],
    rivers: [],
    lakes: [],
    regions: [],
    pins: [
      { id: 'home', name: 'Home', kind: 'home', x: 10, z: 10 },
      { id: 'm', name: 'Mast', kind: 'mast', x: 70, z: 20 },
    ],
    home: { x: 10, z: 10 },
  },
  seen: Uint8Array.from(seen),
  count: seen.filter(Boolean).length,
  rook: { x: 10, z: 10, heading: 0 },
  yaw: 0,
  waypoint: null,
  live: [],
  masts: { found: 0, total: 5 },
});

describe('the map drawing (B32)', () => {
  it('maps world to screen and back, north up or turned', () => {
    for (const up of [Math.PI, 0.7, -2]) {
      const cam: MapCamera = { cx: 30, cz: -12, scale: 2.5, up, w: 400, h: 300 };
      const [sx, sy] = toScreen(cam, 41, 7);
      const w = toWorld(cam, sx, sy);
      expect(w.x).toBeCloseTo(41, 6);
      expect(w.z).toBeCloseTo(7, 6);
    }
    // North up: east is right, south is down.
    const north: MapCamera = { cx: 0, cz: 0, scale: 1, up: Math.PI, w: 100, h: 100 };
    expect(toScreen(north, 10, 0)).toEqual([60, 50]);
    expect(toScreen(north, 0, 10)[1]).toBeCloseTo(60, 9);
  });

  it('gives distance and compass direction', () => {
    expect(bearing({ x: 0, z: 0 }, { x: 0, z: -140 })).toBe('140 m N');
    expect(bearing({ x: 0, z: 0 }, { x: 100, z: 100 })).toBe('140 m SE');
    expect(bearing({ x: 0, z: 0 }, { x: 2, z: 1 })).toBe('here');
  });

  it('hides pins in the fog (home always shows) and picks the one under a tap', () => {
    const layers = { places: true, masts: true, live: true };
    expect(visiblePins(view([1, 0]), layers).map((p) => p.id)).toEqual(['home']);
    expect(visiblePins(view([0, 1]), layers).map((p) => p.id)).toEqual(['home', 'm']);
    expect(visiblePins(view([1, 1]), { ...layers, masts: false }).map((p) => p.id)).toEqual(['home']);
    const cam: MapCamera = { cx: 0, cz: 0, scale: 1, up: Math.PI, w: 200, h: 200 };
    const pins = visiblePins(view([1, 1]), layers);
    const [mx, my] = toScreen(cam, 70, 20);
    expect(pinAt(cam, pins, mx + 5, my, 14)?.id).toBe('m');
    expect(pinAt(cam, pins, mx + 30, my, 14)).toBeNull();
  });
});
