import { describe, expect, it } from 'vitest';
import { FeatureFlags } from './flags';

describe('FeatureFlags', () => {
  it('uses defaults and applies URL-style overrides', () => {
    const f = new FeatureFlags({ sandbox: true, combat: false });
    f.applyOverrides(' -sandbox, +combat, debugGrid ,');
    expect(f.snapshot()).toEqual({ sandbox: false, combat: true, debugGrid: true });
  });
  it('treats unknown flags as off', () => expect(new FeatureFlags({}).isEnabled('nope')).toBe(false));
});
