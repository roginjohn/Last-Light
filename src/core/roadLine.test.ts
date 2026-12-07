import { describe, expect, it } from 'vitest';
import { centreLine, clipLine, legDistance, lineDistance, type Pt } from './roadLine';

const pt = (line: Pt[], i: number): Pt => line.at(i) ?? { x: NaN, z: NaN };

describe('road centre lines (B64)', () => {
  it('give a straight road its two ends', () => {
    expect(centreLine({ x: 10, z: 2, len: 20, width: 7, axis: 'x' })).toEqual([
      { x: 0, z: 2 },
      { x: 20, z: 2 },
    ]);
    expect(centreLine({ x: 0, z: 0, len: 8, width: 7, axis: 'z' })).toEqual([
      { x: 0, z: -4 },
      { x: 0, z: 4 },
    ]);
  });

  it('round a right-angle corner to the radius, tangent on both legs', () => {
    const line = centreLine({
      path: [
        { x: 0, z: 0 },
        { x: 40, z: 0 },
        { x: 40, z: 40 },
      ],
      radius: 10,
      width: 7,
    });
    expect(line[0]).toEqual({ x: 0, z: 0 });
    expect(line.at(-1)).toEqual({ x: 40, z: 40 });
    // The arc starts 10 m before the corner and ends 10 m after it, about a centre at (30, 10).
    expect(pt(line, 1).x).toBeCloseTo(30);
    expect(pt(line, 1).z).toBeCloseTo(0);
    expect(pt(line, -2).x).toBeCloseTo(40);
    expect(pt(line, -2).z).toBeCloseTo(10);
    for (const p of line.slice(1, -1)) expect(Math.hypot(p.x - 30, p.z - 10)).toBeCloseTo(10);
    // Points about every 1.5 m along the arc.
    for (let i = 2; i < line.length - 1; i++)
      expect(Math.hypot(pt(line, i).x - pt(line, i - 1).x, pt(line, i).z - pt(line, i - 1).z)).toBeLessThanOrEqual(1.5);
  });

  it('keep the corner on a short leg, and leave a straight path alone', () => {
    const tight = centreLine({
      path: [
        { x: 0, z: 0 },
        { x: 6, z: 0 },
        { x: 6, z: 40 },
      ],
      radius: 20,
      width: 7,
    });
    expect(pt(tight, 1).x).toBeCloseTo(3); // half the short leg
    const plain = centreLine({
      path: [
        { x: 0, z: 0 },
        { x: 5, z: 0 },
        { x: 10, z: 0 },
      ],
      radius: 10,
      width: 7,
    });
    expect(plain).toEqual([
      { x: 0, z: 0 },
      { x: 5, z: 0 },
      { x: 10, z: 0 },
    ]);
  });

  it('measure distance to the edge of the strip, square at the ends', () => {
    const a = { x: 0, z: 0 },
      b = { x: 10, z: 0 };
    expect(legDistance(a, b, 3.5, 5, 0)).toBeCloseTo(-3.5);
    expect(legDistance(a, b, 3.5, 5, 5)).toBeCloseTo(1.5);
    expect(legDistance(a, b, 3.5, 13, 0)).toBeCloseTo(3);
    expect(legDistance(a, b, 3.5, 13, 7.5)).toBeCloseTo(5);
    const bend = [a, b, { x: 10, z: 10 }];
    expect(lineDistance(bend, 3.5, 10, 5)).toBeCloseTo(-3.5);
    expect(lineDistance(bend, 3.5, 5, 5)).toBeCloseTo(1.5);
  });

  it('cut a line at a tile square, one run per pass through it', () => {
    const line = [
      { x: -10, z: 5 },
      { x: 20, z: 5 },
      { x: 20, z: 30 },
      { x: 5, z: 30 },
      { x: 5, z: -10 },
    ];
    const runs = clipLine(line, 0, 0, 10, 10);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toEqual([
      { x: 0, z: 5 },
      { x: 10, z: 5 },
    ]);
    expect(runs[1]).toEqual([
      { x: 5, z: 10 },
      { x: 5, z: 0 },
    ]);
    expect(clipLine(line, 100, 100, 110, 110)).toEqual([]);
  });
});
