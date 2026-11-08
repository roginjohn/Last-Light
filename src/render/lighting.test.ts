import { describe, expect, it } from 'vitest';
import { isLightPreset, LIGHT_PRESETS, snapToTexel } from './lighting';

describe('lighting', () => {
  it('snaps to the shadow texel grid', () => {
    const texel = 40 / 2048;
    const v = snapToTexel(1.2345, 40, 2048);
    expect(Math.abs(v / texel - Math.round(v / texel))).toBeLessThan(1e-9);
    expect(Math.abs(v - 1.2345)).toBeLessThanOrEqual(texel / 2);
  });
  it('recognises preset names', () => {
    expect(isLightPreset('golden')).toBe(true);
    expect(isLightPreset('disco')).toBe(false);
    expect(Object.keys(LIGHT_PRESETS)).toEqual(['day', 'golden', 'dusk', 'night', 'overcast']);
  });
});
