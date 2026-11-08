import { describe, expect, it } from 'vitest';
import { clampDelta, MAX_FRAME_DELTA } from './time';

describe('clampDelta', () => {
  it('passes normal deltas through', () => expect(clampDelta(1 / 60)).toBeCloseTo(1 / 60));
  it('clamps negative and non-finite deltas to 0', () => {
    expect(clampDelta(-0.5)).toBe(0);
    expect(clampDelta(Number.NaN)).toBe(0);
    expect(clampDelta(Number.POSITIVE_INFINITY)).toBe(0);
  });
  it('caps stalls at the maximum', () => expect(clampDelta(3)).toBe(MAX_FRAME_DELTA));
});
