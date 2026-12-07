import { describe, expect, it } from 'vitest';
import { FeatureFlags } from '../core/flags';
import { withTutorialGate } from './tutorial';

const flags = (query: string, map = 'pinewood') => {
  const f = new FeatureFlags({ tutorial: true, horses: false, zombies: true });
  f.applyOverrides(withTutorialGate(new URLSearchParams(query), map));
  return f.snapshot();
};

describe('page flag overrides', () => {
  it('the tutorial only runs in a real Pinewood game, unless asked for', () => {
    expect(flags('').tutorial).toBe(true);
    expect(flags('', 'harbor-city').tutorial).toBe(false);
    expect(flags('seed=4').tutorial).toBe(false);
    expect(flags('seed=4&flags=tutorial').tutorial).toBe(true);
  });

  it('?features= turns a preview system on (or a system off), as ?flags= does (B62)', () => {
    expect(flags('features=+horses')).toMatchObject({ horses: true, zombies: true });
    expect(flags('features=-zombies,+horses&flags=-tutorial')).toMatchObject({ horses: true, zombies: false, tutorial: false });
  });
});
