import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  blendLight,
  DAY_KEYS,
  isLightPreset,
  LIGHT_PRESETS,
  lightAtHour,
  newMixedLight,
  snapShadowCenter,
  snapToTexel,
  type MixedLight,
} from './lighting';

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

describe('shadow frustum snapping (audit)', () => {
  const size = 52,
    map = 1024,
    texel = size / map;
  const dir = new THREE.Vector3(0.75, 0.62, 0.15).normalize();
  const axes = () => {
    const z = dir.clone(),
      x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), z).normalize(),
      y = new THREE.Vector3().crossVectors(z, x);
    return { x, y, z };
  };
  it('lands on whole texels along the light’s own axes, within half a texel of the focus', () => {
    const { x, y } = axes();
    for (const [fx, fz] of [
      [0, 0],
      [3.21, -7.7],
      [-120.4, 88.05],
    ] as const) {
      const c = snapShadowCenter(fx, fz, dir, size, map, new THREE.Vector3());
      for (const a of [x, y]) {
        const t = c.dot(a) / texel;
        expect(Math.abs(t - Math.round(t))).toBeLessThan(1e-6);
        expect(Math.abs(c.dot(a) - new THREE.Vector3(fx, 0, fz).dot(a))).toBeLessThanOrEqual(texel / 2 + 1e-9);
      }
    }
  });
  it('moves the map by whole texels as the focus walks (no sub-texel crawl)', () => {
    const { x, y } = axes();
    const a = snapShadowCenter(10, 10, dir, size, map, new THREE.Vector3());
    for (let i = 1; i < 50; i++) {
      const b = snapShadowCenter(10 + i * 0.013, 10 - i * 0.007, dir, size, map, new THREE.Vector3());
      for (const ax of [x, y]) {
        const steps = (b.dot(ax) - a.dot(ax)) / texel;
        expect(Math.abs(steps - Math.round(steps))).toBeLessThan(1e-6);
      }
    }
  });
  it('falls back to world snapping with the sun straight overhead', () => {
    const c = snapShadowCenter(1.234, 5.678, new THREE.Vector3(0, 1, 0), size, map, new THREE.Vector3());
    expect(c.y).toBe(0);
    expect(Math.abs(c.x - 1.234)).toBeLessThanOrEqual(texel / 2);
  });
});
