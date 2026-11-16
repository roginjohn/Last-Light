import { describe, expect, it } from 'vitest';
import { admit, dbToGain, place, sliderGain, type Voice } from './mix';

describe('audio mix (B29)', () => {
  it('sliders are perceptual: half is about −12 dB, ends are silence and full', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(1)).toBe(1);
    expect(20 * Math.log10(sliderGain(0.5))).toBeCloseTo(-12, 0);
    expect(dbToGain(-6)).toBeCloseTo(0.5, 1);
  });

  it('a sound fades with distance to nothing at its range, and pans to the camera’s side (centred close up)', () => {
    // Camera's right is +x.
    expect(place(0, 0, 0, 0, 1, 0, 30).gain).toBe(1);
    expect(place(30, 0, 0, 0, 1, 0, 30).gain).toBe(0);
    expect(place(10, 0, 0, 0, 1, 0, 30).gain).toBeGreaterThan(place(20, 0, 0, 0, 1, 0, 30).gain);
    expect(place(10, 0, 0, 0, 1, 0, 30).pan).toBeCloseTo(1, 5); // right of Rook
    expect(place(-10, 0, 0, 0, 1, 0, 30).pan).toBeCloseTo(-1, 5);
    expect(place(0, -10, 0, 0, 1, 0, 30).pan).toBeCloseTo(0, 5); // straight ahead or behind
    expect(Math.abs(place(1, 0, 0, 0, 1, 0, 30).pan)).toBeLessThan(0.3); // under his feet: nearly centred
    // The camera turned: its right is now −z.
    expect(place(0, -10, 0, 0, 0, -1, 30).pan).toBeCloseTo(1, 5);
  });

  it('voices: at most `perId` of one sound and `total` in all; a louder newcomer replaces the quietest', () => {
    const v = (id: string, gain: number, at = 0): Voice => ({ id, gain, at });
    expect(admit([], 'groan', 0.5, 2, 4)).toBe(-1);
    const two = [v('groan', 0.3), v('groan', 0.6)];
    expect(admit(two, 'groan', 0.2, 2, 4)).toBeNull(); // quieter than both: skipped
    expect(admit(two, 'groan', 0.5, 2, 4)).toBe(0); // replaces the quietest groan
    expect(admit(two, 'hit', 0.1, 2, 4)).toBe(-1); // another sound has room
    const full = [v('a', 0.9), v('b', 0.2), v('c', 0.5), v('d', 0.4)];
    expect(admit(full, 'e', 0.3, 3, 4)).toBe(1);
    expect(admit(full, 'e', 0.1, 3, 4)).toBeNull();
  });
});
