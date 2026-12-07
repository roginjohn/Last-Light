import { describe, expect, it } from 'vitest';
import { blackAt, INTRO_SECONDS, lightsOutAt, SHOTS, shotAt } from './beats';

describe('intro timeline (B65)', () => {
  it('runs 45 s in six beats, the shots back to back', () => {
    expect(INTRO_SECONDS).toBe(45);
    expect([...new Set(SHOTS.map((s) => s.beat))]).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 1; i < SHOTS.length; i++) expect(SHOTS[i]?.from).toBe(SHOTS[i - 1]?.to);
    expect(SHOTS.at(-1)?.to).toBe(INTRO_SECONDS);
  });

  it('puts the radio on black, the card last, and a caption on every other shot', () => {
    expect(shotAt(1).shot.caption).toBe('radio');
    expect(blackAt(1)).toBe(1);
    expect(shotAt(43).shot.card).toBe(true);
    expect(SHOTS.filter((s) => !s.card).every((s) => s.caption !== null)).toBe(true);
  });

  it('fades up the town, dips at cuts, and clears as control returns', () => {
    expect(blackAt(8)).toBe(0);
    expect(blackAt(29)).toBe(1);
    expect(blackAt(30)).toBe(0);
    expect(blackAt(42.2)).toBe(1);
    expect(blackAt(44.99)).toBeLessThan(0.05);
  });

  it('puts the lights out street by street, or all at once with motion reduced', () => {
    expect(lightsOutAt(13, 4, false)).toBe(0);
    expect(lightsOutAt(14, 4, false)).toBe(1);
    expect(lightsOutAt(19.5, 4, false)).toBe(4);
    expect(lightsOutAt(14, 4, true)).toBe(4);
  });
});
