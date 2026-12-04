import { describe, expect, it } from 'vitest';
import { frameLayout } from './frame';
import { GRADES, isLook, LOOKS } from './looks';

describe('photo looks (B54)', () => {
  it('every look has a grade; none leaves the picture as rendered', () => {
    for (const l of LOOKS) expect(GRADES[l]).toBeDefined();
    expect(GRADES.none).toMatchObject({ tint: [1, 1, 1], saturation: 1, contrast: 1, lift: 0, vignette: 0, grain: 0 });
    expect(GRADES.mono.saturation).toBe(0);
    expect(GRADES.night.nightVision).toBe(true);
    expect(LOOKS.filter((l) => GRADES[l].nightVision)).toEqual(['night']);
  });
  it('isLook accepts only the looks', () => {
    expect(isLook('film')).toBe(true);
    expect(isLook('sepia')).toBe(false);
  });
});

describe('photo frame (B54)', () => {
  it('scales with the short side and keeps the logo inside the picture', () => {
    const sizes: readonly (readonly [number, number])[] = [
      [1280, 720],
      [2560, 1440],
      [844, 390],
      [720, 1280],
    ];
    for (const [w, h] of sizes) {
      const L = frameLayout(w, h);
      expect(L.border).toBe(Math.round(Math.min(w, h) * 0.022));
      expect(L.title.x).toBeLessThan(w - L.border);
      expect(L.caption.y).toBeLessThan(h - L.border);
      expect(L.title.y).toBeLessThan(L.caption.y);
      expect(L.title.y - L.title.size).toBeGreaterThan(h / 2);
      expect(L.caption.size).toBeGreaterThanOrEqual(8);
    }
    expect(frameLayout(2560, 1440).title.size).toBe(2 * frameLayout(1280, 720).title.size);
  });
});
