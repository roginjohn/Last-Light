import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '.';

const out = { x: 0, z: 0 };

describe('CollisionWorld', () => {
  it('indexes boxes in the spatial hash and removes them', () => {
    const w = new CollisionWorld();
    const id = w.addBox({ x: 10, z: 10, hw: 1, hd: 1, rot: 0 });
    w.addBox({ x: -50, z: 0, hw: 1, hd: 1, rot: 0 });
    expect(w.query(10, 10, 0.5)).toHaveLength(1);
    expect(w.query(0, 0, 0.5)).toHaveLength(0);
    w.remove(id);
    w.remove(id); // twice is harmless
    expect(w.query(10, 10, 0.5)).toHaveLength(0);
    expect(w.size).toBe(1);
  });

  it('finds a large box from any cell it covers', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 0, hw: 20, hd: 1, rot: 0 }); // 40 m long wall spans many 4 m cells
    for (const x of [-19, -7, 0, 11, 19]) expect(w.query(x, 0, 0.3), String(x)).toHaveLength(1);
  });

  it('pushes a circle out of an axis-aligned box face', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 0, hw: 1, hd: 1, rot: 0 });
    expect(w.resolve(1.2, 0, 0.5, out)).toBe(true);
    expect(out.x).toBeCloseTo(1.5);
    expect(out.z).toBeCloseTo(0);
    expect(w.resolve(3, 0, 0.5, out)).toBe(false);
    expect(out).toEqual({ x: 3, z: 0 });
  });

  it('pushes out diagonally from a corner', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 0, hw: 1, hd: 1, rot: 0 });
    w.resolve(1.2, 1.2, 0.5, out);
    expect(Math.hypot(out.x - 1, out.z - 1)).toBeCloseTo(0.5);
  });

  it('a centre inside the box leaves by the nearest face', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 0, hw: 2, hd: 1, rot: 0 });
    w.resolve(0.5, 0.8, 0.3, out);
    expect(out.x).toBeCloseTo(0.5);
    expect(out.z).toBeCloseTo(1.3);
  });

  it('handles rotated boxes', () => {
    const w = new CollisionWorld();
    // A 4 m × 0.2 m wall rotated 90°: it now runs along z.
    w.addBox({ x: 0, z: 0, hw: 2, hd: 0.1, rot: Math.PI / 2 });
    w.resolve(0.3, 1.5, 0.4, out);
    expect(out.x).toBeCloseTo(0.5);
    expect(out.z).toBeCloseTo(1.5);
    expect(w.resolve(0, 2.6, 0.4, out)).toBe(false); // beyond the wall's end
  });

  it('a fast move into a thin wall is stopped, not skipped through', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 1, z: 0, hw: 0.05, hd: 5, rot: 0 });
    w.move(0, 0, 0.3, 3, 0, out); // 3 m in one call: 10× the radius
    expect(out.x).toBeCloseTo(0.65);
  });

  it('slides along a wall when moving into it at an angle', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 1, hw: 10, hd: 0.5, rot: 0 }); // wall face at z = 0.5
    w.move(0, 0, 0.3, 1, 1, out);
    expect(out.z).toBeCloseTo(0.2);
    expect(out.x).toBeCloseTo(1);
  });
});

describe('line of sight (B09)', () => {
  it('is blocked by boxes, including rotated ones, and clear around them', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 5, z: 0, hw: 0.2, hd: 2, rot: 0 });
    w.addBox({ x: 0, z: 10, hw: 2, hd: 0.2, rot: Math.PI / 4 });
    expect(w.segmentClear(0, 0, 10, 0)).toBe(false); // through the wall
    expect(w.segmentClear(0, 3, 10, 3)).toBe(true); // passes beyond its end
    expect(w.segmentClear(-3, 10, 3, 10)).toBe(false); // through the rotated wall
    expect(w.segmentClear(0, 0, 4, 0)).toBe(true); // stops short
    expect(w.segmentClear(1, 1, 1, 1)).toBe(true); // zero length
  });
});

describe('gates (B14)', () => {
  it('stop everyone but bodies that pass gates', () => {
    const w = new CollisionWorld();
    w.addBox({ x: 0, z: 0, hw: 0.2, hd: 1, rot: 0 }, 1, true);
    const out = { x: 0, z: 0 };
    w.move(-1, 0, 0.35, 2, 0, out);
    expect(out.x).toBeLessThan(-0.5); // a zombie stops at it
    w.move(-1, 0, 0.35, 2, 0, out, true);
    expect(out.x).toBeCloseTo(1); // Rook walks through
  });
});
