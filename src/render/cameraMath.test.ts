import { describe, expect, it } from 'vitest';
import { applyDeadzone, decayTrauma, lookAhead, orthoHalfHeight, screenToWorldMove, shakeOffset } from './cameraMath';

const YAW = Math.PI / 4;

describe('camera math', () => {
  it('deadzone holds still inside the radius and follows outside it', () => {
    expect(applyDeadzone(0, 0, 0.3, 0, 0.5)).toEqual({ x: 0, z: 0 });
    const f = applyDeadzone(0, 0, 2, 0, 0.5);
    expect(f.x).toBeCloseTo(1.5);
  });
  it('look-ahead follows velocity and is capped', () => {
    expect(lookAhead(2, 0, 0.5, 5)).toEqual({ x: 1, z: 0 });
    const capped = lookAhead(10, 10, 1, 2);
    expect(Math.hypot(capped.x, capped.z)).toBeCloseTo(2);
  });
  it('trauma decays to zero within a second and stays in range', () => {
    let t = 1;
    for (let i = 0; i < 60; i++) t = decayTrauma(t, 1 / 60);
    expect(t).toBe(0);
    expect(decayTrauma(5, 0)).toBe(1);
  });
  it('shake is bounded, zero without trauma, and scales with trauma²', () => {
    for (let i = 0; i < 200; i++) {
      const s = shakeOffset(1, i * 0.016, 0.3);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(0.3 + 1e-9);
    }
    expect(shakeOffset(0, 1.23, 0.3)).toEqual({ x: 0, y: 0, roll: 0 });
    expect(Math.abs(shakeOffset(0.5, 0.7, 1).x)).toBeCloseTo(Math.abs(shakeOffset(1, 0.7, 1).x) / 4);
  });
  it('orthographic framing matches the perspective view at the target distance', () => {
    expect(orthoHalfHeight(16.5, 38)).toBeCloseTo(16.5 * Math.tan((19 * Math.PI) / 180));
  });
  it('maps screen input to world movement for the 45° camera', () => {
    const up = screenToWorldMove(0, 1, YAW),
      right = screenToWorldMove(1, 0, YAW);
    expect(up.x).toBeLessThan(0);
    expect(up.z).toBeLessThan(0);
    expect(Math.hypot(up.x, up.z)).toBeCloseTo(1);
    expect(up.x * right.x + up.z * right.z).toBeCloseTo(0);
    expect(screenToWorldMove(0, 0, YAW)).toEqual({ x: 0, z: 0 });
  });
});
