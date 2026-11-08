import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../collision';
import { FlowField, NavGrid } from './nav';

const out = { x: 0, z: 0 };

/** A 40 m grid with a wall across the middle (gap at the top) and the goal on the far side. */
function world() {
  const c = new CollisionWorld();
  c.addBox({ x: 0, z: -4, hw: 0.5, hd: 16, rot: 0 }); // wall at x = 0 from z = −20 to 12, gap above
  return NavGrid.fromCollision(c, -20, -20, 40, 0.3);
}

describe('nav grid and flow fields (B09)', () => {
  it('rasterises static colliders into blocked cells', () => {
    const nav = world();
    expect(nav.isBlocked(nav.cellX(0), nav.cellZ(0))).toBe(true);
    expect(nav.isBlocked(nav.cellX(0), nav.cellZ(15))).toBe(false); // the gap
    expect(nav.isBlocked(nav.cellX(5), nav.cellZ(0))).toBe(false);
    expect(nav.isBlocked(-1, 0)).toBe(true); // outside the grid counts as blocked
  });

  it('routes around the wall through the gap', () => {
    const nav = world();
    const f = new FlowField(nav, 40);
    f.build(8, 0);
    // From the other side of the wall, the path distance is much longer than the straight line.
    expect(f.distance(-8, 0)).toBeGreaterThan(30);
    // Following the field from there reaches the goal without entering a blocked cell.
    let x = -8.5,
      z = 0.5;
    for (let step = 0; step < 200 && f.direction(x, z, out); step++) {
      x += out.x * 0.5;
      z += out.z * 0.5;
      expect(nav.isBlocked(nav.cellX(x), nav.cellZ(z)), `step ${step} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(false);
    }
    expect(Math.hypot(x - 8, z)).toBeLessThan(1.5);
  });

  it('never cuts a blocked corner diagonally', () => {
    const c = new CollisionWorld();
    c.addBox({ x: 0.5, z: 1.5, hw: 0.5, hd: 0.5, rot: 0 }); // one blocked cell
    const nav = NavGrid.fromCollision(c, -10, -10, 20, 0.1);
    const f = new FlowField(nav, 20);
    f.build(1.5, 2.5); // goal diagonal past the block's corner
    expect(f.direction(0.5, 2.5, out)).toBe(true);
    expect([out.x, out.z]).toEqual([1, 0]); // goes round, not through the corner
  });

  it('only rebuilds when the goal changes cell, and costs little', () => {
    const nav = world();
    const f = new FlowField(nav, 72);
    expect(f.build(3.2, 3.2)).toBe(true);
    expect(f.build(3.7, 3.9)).toBe(false); // same cell
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) f.build(i % 2 ? 3.5 : 6.5, 0.5);
    expect((performance.now() - t0) / 50).toBeLessThan(2.5); // ms per 72×72 build (1.1 ms measured on the real street)
  });

  it('marks cells outside the window and unreachable cells', () => {
    const c = new CollisionWorld();
    c.addBox({ x: 5, z: 5, hw: 2, hd: 0.3, rot: 0 });
    c.addBox({ x: 5, z: 9, hw: 2, hd: 0.3, rot: 0 });
    c.addBox({ x: 3, z: 7, hw: 0.3, hd: 2.3, rot: 0 });
    c.addBox({ x: 7, z: 7, hw: 0.3, hd: 2.3, rot: 0 }); // a sealed box around (5, 7)
    const nav = NavGrid.fromCollision(c, -20, -20, 40, 0.2);
    const f = new FlowField(nav, 24);
    f.build(-5, -5);
    expect(f.direction(5.5, 7.5, out)).toBe(false); // sealed in
    expect(f.distance(19, 19)).toBe(Infinity); // outside the 24 m window
  });

  it('breakable walls (B10) cost extra: the field goes round through a near gap, or through the wall when the detour is long', () => {
    const c = new CollisionWorld();
    const nav = NavGrid.fromCollision(c, -20, -20, 40, 0.3);
    // A breakable wall across x = 0 from z = −20 to 12 (gap above), like the static one in world().
    nav.stampWall(7, { x: 0, z: -4, hw: 0.15, hd: 16, rot: 0 }, 0.3, true);
    expect(nav.wallAt(0, 0)).toBe(7);
    expect(nav.wallAt(0, 15)).toBe(-1);
    const cheap = new FlowField(nav, 40, 2),
      dear = new FlowField(nav, 40, 100);
    cheap.build(8, 0);
    dear.build(8, 0);
    expect(cheap.distance(-8, 0)).toBeCloseTo(16 + 2 * 2); // straight through, paying 2 m for each of the 2 wall cells
    expect(dear.distance(-8, 0)).toBeGreaterThan(30); // round by the gap
    // Breaking the wall clears its cells: the field goes straight through for free.
    nav.stampWall(7, { x: 0, z: -4, hw: 0.15, hd: 16, rot: 0 }, 0.3, false);
    dear.invalidate();
    dear.build(8, 0);
    expect(dear.distance(-8, 0)).toBeLessThan(17);
  });
});
