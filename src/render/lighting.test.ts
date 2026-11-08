import { describe, expect, it } from 'vitest';
import { blendLight, DAY_KEYS, isLightPreset, LIGHT_PRESETS, lightAtHour, newMixedLight, snapToTexel, type MixedLight } from './lighting';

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

describe('day/night lighting (B12)', () => {
  const same = (a: MixedLight, b: MixedLight) => {
    expect(a.sky.getHex()).toBe(b.sky.getHex());
    expect(a.fog.getHex()).toBe(b.fog.getHex());
    expect(a.hemi).toBeCloseTo(b.hemi, 6);
    expect(a.sunIntensity).toBeCloseTo(b.sunIntensity, 6);
  };

  it('a blend at 0 or 1 is exactly the preset; halfway is in between', () => {
    same(blendLight('day', 'night', 0, newMixedLight()), blendLight('day', 'day', 0, newMixedLight()));
    same(blendLight('day', 'night', 1, newMixedLight()), blendLight('night', 'night', 0, newMixedLight()));
    const mid = blendLight('day', 'night', 0.5, newMixedLight());
    expect(mid.hemi).toBeCloseTo((LIGHT_PRESETS.day.hemi + LIGHT_PRESETS.night.hemi) / 2, 6);
    expect(mid.fogFar).toBeCloseTo((LIGHT_PRESETS.day.fogFar + LIGHT_PRESETS.night.fogFar) / 2, 6);
    expect(mid.dir.length()).toBeCloseTo(1, 6);
  });

  it('noon is daylight, midnight is night, and each key hour shows its preset', () => {
    for (const k of DAY_KEYS) same(lightAtHour(k.hour % 24, newMixedLight()), blendLight(k.preset, k.preset, 0, newMixedLight()));
    same(lightAtHour(12, newMixedLight()), blendLight('day', 'day', 0, newMixedLight()));
    same(lightAtHour(0, newMixedLight()), blendLight('night', 'night', 0, newMixedLight()));
  });

  it('changes smoothly through the whole day (no jumps between frames)', () => {
    const prev = lightAtHour(0, newMixedLight()),
      cur = newMixedLight();
    let worst = 0;
    for (let h = 0.01; h < 24; h += 0.01) {
      lightAtHour(h, cur);
      worst = Math.max(
        worst,
        Math.abs(cur.hemi - prev.hemi),
        Math.abs(cur.sunIntensity - prev.sunIntensity) / 3,
        cur.fog.clone().sub(prev.fog).getHSL({ h: 0, s: 0, l: 0 }).l,
      );
      prev.sky.copy(cur.sky);
      prev.fog.copy(cur.fog);
      prev.hemi = cur.hemi;
      prev.sunIntensity = cur.sunIntensity;
    }
    expect(worst).toBeLessThan(0.05); // per 36 s of clock time, i.e. well under a percent per frame
    // Night is genuinely darker than day.
    expect(lightAtHour(1, newMixedLight()).sunIntensity).toBeLessThan(lightAtHour(12, newMixedLight()).sunIntensity / 3);
  });
});
