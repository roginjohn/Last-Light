import { describe, expect, it } from 'vitest';
import { chooseTier, resolutionPlan, resolveTier } from './quality';

const desktop = { cores: 12, memoryGB: 16, mobile: false, gpu: 'NVIDIA GeForce RTX 3060' };

describe('quality tiers', () => {
  it('picks high for a discrete desktop GPU', () => expect(chooseTier(desktop)).toBe('high'));
  it('picks medium for integrated graphics', () => expect(chooseTier({ ...desktop, gpu: 'Intel(R) UHD Graphics 620' })).toBe('medium'));
  it('picks low for software rendering', () => expect(chooseTier({ ...desktop, gpu: 'ANGLE (Google, SwiftShader)' })).toBe('low'));
  it('phones get the mobile tier, including iPhones (no deviceMemory, masked "Apple GPU"); weak phones stay low', () => {
    // Safari reports no deviceMemory (the probe assumes 4) and masks the GPU as "Apple GPU".
    expect(chooseTier({ cores: 6, memoryGB: 4, mobile: true, gpu: 'Apple GPU' })).toBe('mobile');
    expect(chooseTier({ cores: 8, memoryGB: 8, mobile: true, gpu: 'Adreno 740' })).toBe('mobile');
    expect(chooseTier({ cores: 4, memoryGB: 2, mobile: true, gpu: 'Mali-G52' })).toBe('low');
    expect(resolveTier('mobile', desktop)).toBe('mobile');
  });
  it("render size: phones and desktops follow the frame pace (weak phones from the screen's own size); software renderers never scale", () => {
    const iphone = { cores: 6, memoryGB: 4, mobile: true, gpu: 'Apple GPU' };
    expect(resolutionPlan('mobile', iphone)).toEqual({ pixelRatioCap: 2, dynamic: true, minScale: 0.6 });
    expect(resolutionPlan('low', { cores: 4, memoryGB: 2, mobile: true, gpu: 'Mali-G52' })).toEqual({
      pixelRatioCap: 1,
      dynamic: true,
      minScale: 0.6,
    });
    expect(resolutionPlan('low', desktop)).toEqual({ pixelRatioCap: 0.75, dynamic: false, minScale: 0.6 });
    // B58: desktops on Medium and High follow the frame pace too, but never below 0.75.
    expect(resolutionPlan('high', desktop)).toEqual({ pixelRatioCap: 1.5, dynamic: true, minScale: 0.75 });
    expect(resolutionPlan('medium', { ...desktop, gpu: 'Intel(R) Iris Xe' })).toEqual({
      pixelRatioCap: 1.25,
      dynamic: true,
      minScale: 0.75,
    });
    expect(resolutionPlan('high', { ...desktop, gpu: 'SwiftShader' }).dynamic).toBe(false);
    const ci = { ...iphone, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))' };
    expect(resolutionPlan('mobile', ci).dynamic).toBe(false);
    expect(resolutionPlan('low', ci)).toEqual({ pixelRatioCap: 0.75, dynamic: false, minScale: 0.6 });
    expect(resolutionPlan('mobile', undefined).dynamic).toBe(true);
  });
  it('honours a valid explicit request and ignores junk', () => {
    expect(resolveTier('low', desktop)).toBe('low');
    expect(resolveTier('ultra', desktop)).toBe('high');
    expect(resolveTier(null, desktop)).toBe('high');
  });
});
