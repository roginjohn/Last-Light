import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { keptSlices, loadParts, persist, saveParts } from './persist';
import { Simulation } from './simulation';

const part = (sim: Simulation, key: string, box: { n: number }) =>
  persist(sim, { key, schema: v.object({ n: v.number() }), save: () => ({ n: box.n }), load: (d) => void (box.n = d.n) });

describe('save parts (B21, B37: parts that register after startup)', () => {
  it('a slice loaded before its part registers is kept in saves, then handed to the part when it does', () => {
    const a = new Simulation(1);
    const early = { n: 1 },
      late = { n: 2 };
    part(a, 'early', early);
    part(a, 'late', late);
    const data = saveParts(a);

    const b = new Simulation(1);
    const early2 = { n: 0 },
      late2 = { n: 0 };
    part(b, 'early', early2);
    loadParts(b, data);
    expect(early2.n).toBe(1);
    // Saved before the late part loads: its slice isn't lost.
    expect(saveParts(b)).toEqual({ early: { n: 1 }, late: { n: 2 } });
    part(b, 'late', late2);
    expect(late2.n).toBe(2);
    late2.n = 5;
    expect(saveParts(b)).toEqual({ early: { n: 1 }, late: { n: 5 } });
  });

  it('a held slice that no longer fits its part is kept and reported, never dropped (B62); the part starts fresh', () => {
    const b = new Simulation(1);
    const said: string[] = [];
    b.events.on('save/sliceKept', (e) => said.push(`${e.key}: ${e.issue}`));
    loadParts(b, { late: { n: 'x', more: [1] } });
    const box = { n: 7 };
    part(b, 'late', box);
    expect(box.n).toBe(7);
    expect(said).toEqual([expect.stringMatching(/^late: n /)]);
    expect(Object.keys(keptSlices(b))).toEqual(['late']);
    // The part plays on from fresh, but the save gives back what the newer build wrote, untouched.
    box.n = 9;
    expect(saveParts(b)).toEqual({ late: { n: 'x', more: [1] } });
    // Loading another save forgets it.
    loadParts(b, { late: { n: 3 } });
    expect(keptSlices(b)).toEqual({});
  });
});
