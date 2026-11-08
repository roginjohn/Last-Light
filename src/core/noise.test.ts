import { describe, expect, it } from 'vitest';
import { fbm2, valueNoise2 } from './noise';

describe('noise', () => {
  it('is deterministic and continuous', () => {
    expect(valueNoise2(3.3, 7.1)).toBe(valueNoise2(3.3, 7.1));
    expect(Math.abs(valueNoise2(3.3, 7.1) - valueNoise2(3.3001, 7.1))).toBeLessThan(0.01);
  });
  it('fbm stays in [0, 1)', () => {
    for (let i = 0; i < 2000; i++) {
      const v = fbm2(i * 0.37, i * 0.11);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
