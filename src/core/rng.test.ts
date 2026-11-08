import { describe, expect, it } from 'vitest';
import { Rng } from './rng';

const seq = (r: Rng, n = 8) => Array.from({ length: n }, () => r.next());

describe('Rng', () => {
  it('is reproducible from a seed', () => expect(seq(new Rng(42))).toEqual(seq(new Rng(42))));
  it('differs between seeds', () => expect(seq(new Rng(42))).not.toEqual(seq(new Rng(43))));
  it('stays in [0, 1) and is roughly uniform', () => {
    const r = new Rng('uniform');
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeGreaterThan(0.48);
    expect(sum / 20000).toBeLessThan(0.52);
  });
  it('int() covers both ends inclusively', () => {
    const r = new Rng(1);
    const seen = new Set(Array.from({ length: 500 }, () => r.int(1, 3)));
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });
  it('forks are deterministic and independent', () => {
    expect(seq(new Rng(7).fork('tiles'))).toEqual(seq(new Rng(7).fork('tiles')));
    expect(seq(new Rng(7).fork('tiles'))).not.toEqual(seq(new Rng(7).fork('loot')));
  });
});
