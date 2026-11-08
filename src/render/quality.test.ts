import { describe, expect, it } from 'vitest';
import { chooseTier, resolveTier } from './quality';

const desktop = { cores: 12, memoryGB: 16, mobile: false, gpu: 'NVIDIA GeForce RTX 3060' };

describe('quality tiers', () => {
  it('picks high for a discrete desktop GPU', () => expect(chooseTier(desktop)).toBe('high'));
  it('picks medium for integrated graphics', () => expect(chooseTier({ ...desktop, gpu: 'Intel(R) UHD Graphics 620' })).toBe('medium'));
  it('picks low for software rendering', () => expect(chooseTier({ ...desktop, gpu: 'ANGLE (Google, SwiftShader)' })).toBe('low'));
  it('is conservative on phones', () => {
    expect(chooseTier({ cores: 8, memoryGB: 4, mobile: true, gpu: 'Adreno 610' })).toBe('low');
    expect(chooseTier({ cores: 8, memoryGB: 8, mobile: true, gpu: 'Adreno 740' })).toBe('medium');
  });
  it('honours a valid explicit request and ignores junk', () => {
    expect(resolveTier('low', desktop)).toBe('low');
    expect(resolveTier('ultra', desktop)).toBe('high');
    expect(resolveTier(null, desktop)).toBe('high');
  });
});
