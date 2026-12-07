import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dawnness, gradeAt, isGradeWeather, newGrade, nightness } from './grade';
import { SceneLighting } from './lighting';
import { LOOK } from './looks';
import { QUALITY_PRESETS } from './quality';
import { RIM } from './rim';

describe('grading by time of day and weather (B66)', () => {
  it('night runs from dusk to before dawn; dawn sits around sunrise', () => {
    expect(nightness(12)).toBe(0);
    expect(nightness(0)).toBe(1);
    expect(nightness(21)).toBe(1);
    expect(nightness(3)).toBe(1);
    expect(nightness(20.1)).toBeGreaterThan(0.95); // Night 1 at 20:06 is already night
    expect(nightness(19)).toBeGreaterThan(0);
    expect(nightness(19)).toBeLessThan(1);
    expect(nightness(7)).toBe(0);
    expect(dawnness(5.6)).toBeGreaterThan(0.9);
    expect(dawnness(0)).toBe(0);
    expect(dawnness(12)).toBe(0);
    expect(dawnness(20)).toBe(0);
  });

  it('a clear day is exactly neutral, so the day look and its goldens are unchanged', () => {
    for (const h of [9, 12, 15]) {
      const g = gradeAt(h, 'clear', newGrade());
      expect(g.exposure).toBe(1);
      expect(g.key).toEqual([1, 1, 1]);
      expect(g.fill).toEqual([1, 1, 1]);
      expect(g.rim).toBe(0);
    }
  });

  it('night is cool with a full rim; rain cools and darkens; heat warms; fog softens the rim', () => {
    const night = gradeAt(0, 'clear', newGrade());
    expect(night.rim).toBe(1);
    expect(night.key[2]).toBeGreaterThan(night.key[0]); // the moon is blue
    const rain = gradeAt(12, 'rain', newGrade());
    expect(rain.exposure).toBeLessThan(1);
    expect(rain.key[2]).toBeGreaterThan(rain.key[0]);
    const heat = gradeAt(12, 'heat', newGrade());
    expect(heat.key[0]).toBeGreaterThan(heat.key[2]);
    expect(gradeAt(0, 'fog', newGrade()).rim).toBeLessThan(1);
    expect(gradeAt(0, 'storm', newGrade()).exposure).toBeLessThan(gradeAt(0, 'rain', newGrade()).exposure);
  });

  it('knows the weather kinds and grades anything else as clear', () => {
    expect(['clear', 'fog', 'heat', 'rain', 'storm'].every(isGradeWeather)).toBe(true);
    expect(isGradeWeather('snow')).toBe(false);
    expect(isGradeWeather(undefined)).toBe(false);
  });

  it('scene lighting: midnight drives the rim, glow and exposure; a fixed golden preset stays neutral', () => {
    const scene = new THREE.Scene();
    const L = new SceneLighting(scene, QUALITY_PRESETS.medium, 'golden');
    expect(RIM.llRim.value).toBe(0);
    expect(LOOK.llGlow.value).toBe(1);
    expect(LOOK.llWind.value).toBe(0);
    expect(L.exposure).toBe(1);
    L.setHour(0);
    expect(RIM.llRim.value).toBe(1);
    expect(LOOK.llGlow.value).toBeGreaterThan(2); // lit windows and lamps up at night
    expect(LOOK.llWind.value).toBeGreaterThan(0);
    expect(LOOK.llWet.value).toBe(0); // wet roads are High only
    L.setHour(12);
    expect(RIM.llRim.value).toBe(0);
    expect(LOOK.llGlow.value).toBe(1);
    expect(L.exposure).toBe(1);
    L.apply('golden');
    expect(LOOK.llWind.value).toBe(0); // look-dev's mockup golden holds still
  });

  it('picture only: a held hour changes the light, not the clock hour it was given', () => {
    const L = new SceneLighting(new THREE.Scene(), QUALITY_PRESETS.low, 'golden');
    L.hold = 0;
    L.setHour(12);
    expect(L.hour).toBe(12);
    expect(L.shownHour).toBe(0);
    expect(RIM.llRim.value).toBe(1); // Low keeps the rim
    expect(LOOK.llGlow.value).toBe(1); // ...but not the window glow
  });

  it('High wets the roads in rain and storms', () => {
    const L = new SceneLighting(new THREE.Scene(), QUALITY_PRESETS.high, 'golden');
    L.weather = 'storm';
    L.setHour(12);
    expect(LOOK.llWet.value).toBe(1);
    L.weather = 'clear';
    L.setHour(12);
    expect(LOOK.llWet.value).toBe(0);
  });
});
