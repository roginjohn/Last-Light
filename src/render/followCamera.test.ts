import { describe, expect, it } from 'vitest';
import { screenToWorldMove } from './followCamera';

describe('screenToWorldMove', () => {
  it('maps screen up to "away from the camera" and keeps unit length', () => {
    const up = screenToWorldMove(0, 1);
    expect(up.x).toBeLessThan(0);
    expect(up.z).toBeLessThan(0);
    expect(Math.hypot(up.x, up.z)).toBeCloseTo(1);
  });
  it('right is perpendicular to up', () => {
    const up = screenToWorldMove(0, 1),
      right = screenToWorldMove(1, 0);
    expect(up.x * right.x + up.z * right.z).toBeCloseTo(0);
  });
  it('no input means no movement', () => expect(screenToWorldMove(0, 0)).toEqual({ x: 0, z: 0 }));
});
