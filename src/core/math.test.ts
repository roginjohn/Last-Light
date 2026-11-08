import { describe, expect, it } from 'vitest';
import { damp, lerp, lerpAngle } from './math';

describe('math', () => {
  it('lerps', () => expect(lerp(2, 4, 0.25)).toBe(2.5));
  it('interpolates angles across the wrap point the short way', () => {
    const r = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.abs(r) - Math.PI)).toBeLessThan(1e-9);
  });
  it('damp is frame-rate independent', () => {
    const one = damp(0.2, 1 / 30);
    const two = 1 - (1 - damp(0.2, 1 / 60)) ** 2;
    expect(one).toBeCloseTo(two, 10);
  });
});
