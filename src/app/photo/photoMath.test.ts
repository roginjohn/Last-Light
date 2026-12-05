import { describe, expect, it } from 'vitest';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import { distanceToZoom, panFocus, PHOTO, pitchToTilt, POSES, shotName, tiltToPitch, zoomToDistance } from './photoMath';

describe('photo mode math (B54)', () => {
  it('zoom and tilt map onto the ranges and back, clamped', () => {
    expect(zoomToDistance(0)).toBe(PHOTO.far);
    expect(zoomToDistance(1)).toBe(PHOTO.near);
    expect(zoomToDistance(2)).toBe(PHOTO.near);
    expect(distanceToZoom(zoomToDistance(0.37))).toBeCloseTo(0.37);
    expect(tiltToPitch(0)).toBe(PHOTO.low);
    expect(tiltToPitch(1)).toBe(PHOTO.high);
    expect(pitchToTilt(tiltToPitch(0.6))).toBeCloseTo(0.6);
    expect(pitchToTilt(200)).toBe(1);
  });
  it('panning goes away from the camera on up, right on right, at any yaw', () => {
    const at = { x: 0, z: 0 };
    // Yaw 0: the camera sits on +z looking toward −z.
    expect(panFocus(at, { x: 0, y: 1 }, 0, 2, null)).toEqual({ x: 0, z: -2 });
    const r = panFocus(at, { x: 1, y: 0 }, 0, 2, null);
    expect(r.x).toBeCloseTo(2);
    expect(r.z).toBeCloseTo(0);
    const turned = panFocus(at, { x: 0, y: 1 }, Math.PI / 2, 1, null);
    expect(turned.x).toBeCloseTo(-1);
    expect(turned.z).toBeCloseTo(0);
  });
  it('the free camera stays within roam of Rook', () => {
    const anchor = { x: 10, z: 10 };
    const far = panFocus({ x: 10, z: 10 }, { x: 1, y: 0 }, 0, 500, anchor);
    expect(Math.hypot(far.x - anchor.x, far.z - anchor.z)).toBeCloseTo(PHOTO.roam);
    const near = panFocus({ x: 10, z: 10 }, { x: 1, y: 0 }, 0, 3, anchor);
    expect(near.x).toBeCloseTo(13);
  });
  it('names the shot by map, day and local time', () => {
    const at = new Date(2026, 11, 4, 9, 5, 7);
    expect(shotName('Pinewood Hollow', 3, at)).toBe('last-light-pinewood-hollow-day-3-2026-12-04-090507.png');
    expect(shotName('Harbor City', null, at)).toBe('last-light-harbor-city-2026-12-04-090507.png');
    expect(shotName('!!!', 1, at)).toBe('last-light-map-day-1-2026-12-04-090507.png');
  });
  it('every pose names a clip Rook has, at a moment inside it', () => {
    const ids = new Set([...Object.values(ROOK_LOCOMOTION), ...ROOK_ACTIONS].map((c) => c.id));
    expect(POSES[0]?.id).toBe('game');
    for (const p of POSES.slice(1)) {
      expect(ids.has(p.clip), p.clip).toBe(true);
      expect(p.at).toBeGreaterThanOrEqual(0);
      expect(p.at).toBeLessThanOrEqual(1);
    }
    expect(new Set(POSES.map((p) => p.id)).size).toBe(POSES.length);
  });
});
