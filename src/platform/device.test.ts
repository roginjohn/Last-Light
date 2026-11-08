import { describe, expect, it } from 'vitest';
import { classify } from './device';

describe('size classes (MOBILE_PLAN §5.1)', () => {
  it('every target iPhone is a phone, in both orientations (13 mini floor to 17 Pro Max)', () => {
    for (const [w, h] of <[number, number][]>[
      [712, 327],
      [750, 342],
      [852, 393],
      [838, 390],
      [956, 440],
    ]) {
      expect(classify(w, h, true)).toBe('phone-landscape');
      expect(classify(h, w, true)).toBe('phone-portrait');
    }
  });

  it('touch with a big screen is a tablet; a mouse is desktop at any size; ?device= forces a class', () => {
    expect(classify(1194, 834, true)).toBe('tablet');
    expect(classify(1280, 720, false)).toBe('desktop');
    expect(classify(800, 400, false)).toBe('desktop'); // a small desktop window keeps the desktop layout
    expect(classify(1280, 720, false, 'phone')).toBe('phone-landscape');
    expect(classify(390, 844, true, 'desktop')).toBe('desktop');
    expect(classify(1280, 720, false, 'tablet')).toBe('tablet');
  });
});
