import { describe, expect, it } from 'vitest';
import { planIssues, planOf, planToWorld, roomAt, wallRuns, worldToPlan } from './siteLayout';

const must = <T>(v: T | null): T => {
  if (v === null) throw new Error('no plan');
  return v;
};

describe('site floor plans (B48)', () => {
  const plan = must(planOf({ w: 10, d: 6, rooms: [0, 0, 5, 6, 5, 0, 10, 6], doors: [0, 3, 1, 1.4, 5, 3, 1, 1.2] }));

  it('reads rooms and doors, and works out what each door joins', () => {
    expect(plan.rooms).toHaveLength(2);
    expect(plan.doors.map((d) => [d.a, d.b])).toEqual([
      [0, -1],
      [0, 1],
    ]);
    expect(planIssues(plan)).toEqual([]);
    expect(planOf({ w: 10, d: 6, rooms: [0, 0, 5], doors: [] })).toBeNull();
  });

  it('finds overlapping rooms, narrow doors and doors to nowhere', () => {
    const bad = must(planOf({ w: 10, d: 6, rooms: [0, 0, 6, 6, 5, 0, 10, 6], doors: [3, 3, 1, 1, 7, 3, 1, 1.4] }));
    const issues = planIssues(bad).join('\n');
    expect(issues).toMatch(/rooms 0 and 1 overlap/);
    expect(issues).toMatch(/door 0 is narrower/);
    expect(issues).toMatch(/door \d doesn't join/);
  });

  it('cuts door gaps out of shared walls, each wall once', () => {
    const runs = wallRuns(plan);
    const middle = runs.filter((r) => r.axis === 1 && r.at === 5);
    expect(middle).toHaveLength(2);
    expect(middle.reduce((n, r) => n + r.to - r.from, 0)).toBeCloseTo(6 - 1.2, 5);
    expect(runs.filter((r) => r.axis === 0)).toHaveLength(2); // north and south, each one run
  });

  it('maps plan metres to the world and back, turned like the props', () => {
    for (const rot of [0, 0.7, Math.PI / 2]) {
      const at = { x: 40, z: -12, rot };
      const w = planToWorld(plan, at, 2, 1);
      const p = worldToPlan(plan, at, w.x, w.z);
      expect(p.x).toBeCloseTo(2, 6);
      expect(p.z).toBeCloseTo(1, 6);
    }
    expect(planToWorld(plan, { x: 0, z: 0, rot: 0 }, 5, 3)).toEqual({ x: 0, z: 0 });
    expect(roomAt(plan, 7, 3)).toBe(1);
    expect(roomAt(plan, 11, 3)).toBe(-1);
  });
});
