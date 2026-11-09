import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import { rollLoot } from './loot';

const table = {
  id: 't',
  rolls: 1,
  entries: [
    { item: 'a', weight: 4, min: 1, max: 1 },
    { item: 'b', weight: 2, min: 2, max: 5 },
    { item: 'c', weight: 1, min: 3, max: 3 },
  ],
};

describe('loot tables (B14)', () => {
  it('picks entries in proportion to their weights', () => {
    const rng = new Rng(1);
    const hits: Record<string, number> = { a: 0, b: 0, c: 0 };
    const N = 21_000;
    for (let i = 0; i < N; i++) for (const f of rollLoot(table, rng)) hits[f.item]! += 1;
    expect(hits.a! / N).toBeCloseTo(4 / 7, 1.5);
    expect(hits.b! / N).toBeCloseTo(2 / 7, 1.5);
    expect(hits.c! / N).toBeCloseTo(1 / 7, 1.5);
  });

  it('counts stay within [min, max], and every value comes up', () => {
    const rng = new Rng(2);
    const seen = new Set<number>();
    for (let i = 0; i < 4000; i++)
      for (const f of rollLoot(table, rng))
        if (f.item === 'b') {
          expect(f.count).toBeGreaterThanOrEqual(2);
          expect(f.count).toBeLessThanOrEqual(5);
          seen.add(f.count);
        }
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });

  it('several rolls merge the same item; zero rolls give nothing', () => {
    const one = { id: 'one', rolls: 4, entries: [{ item: 'x', weight: 1, min: 2, max: 2 }] };
    expect(rollLoot(one, new Rng(3))).toEqual([{ item: 'x', count: 8 }]);
    expect(rollLoot({ ...one, rolls: 0 }, new Rng(3))).toEqual([]);
  });

  it('scarcity scales rolls and counts, never below one', () => {
    const many = { id: 'm', rolls: 4, entries: [{ item: 'x', weight: 1, min: 6, max: 6 }] };
    expect(rollLoot(many, new Rng(4), 0.5)).toEqual([{ item: 'x', count: 6 }]); // 2 rolls × 3
    const tiny = { id: 'tiny', rolls: 1, entries: [{ item: 'x', weight: 1, min: 1, max: 1 }] };
    expect(rollLoot(tiny, new Rng(4), 0.1)).toEqual([{ item: 'x', count: 1 }]);
  });

  it('is deterministic for a seed', () => {
    const a = new Rng(9),
      b = new Rng(9);
    for (let i = 0; i < 50; i++) expect(rollLoot(table, a)).toEqual(rollLoot(table, b));
  });
});
