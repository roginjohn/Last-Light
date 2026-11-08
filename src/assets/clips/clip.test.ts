import { describe, expect, it } from 'vitest';
import { sampleJoint, validateClip, type Clip, type JointOffsets } from './clip';
import { ZOMBIE_CLIPS } from './zombie';

const out = (): JointOffsets => ({ x: 0, y: 0, z: 0, py: 0 });

describe('animation clips', () => {
  it('every shipped clip is valid', () => {
    for (const c of ZOMBIE_CLIPS) expect(validateClip(c), c.id).toEqual([]);
    expect(new Set(ZOMBIE_CLIPS.map((c) => c.id)).size).toBe(ZOMBIE_CLIPS.length);
  });

  it('rejects bad clips', () => {
    const bad: Clip = {
      id: 'bad',
      duration: 0,
      speed: -1,
      keys: [0, 0.6, 0.5],
      tracks: { legR: { x: [0, Number.NaN, 1] }, head: { y: [0, 1] } },
    };
    const problems = validateClip(bad);
    expect(problems).toEqual(
      expect.arrayContaining([
        'bad: duration must be > 0',
        'bad: speed must be ≥ 0',
        'bad: keys must start at 0 and end at 1',
        'bad: keys must increase',
        'bad.legR.x: values must be finite',
        'bad.legR.x: a looping clip must end where it starts',
        'bad.head.y: 2 values for 3 keys',
      ]),
    );
  });

  it('samples linearly between keys and wraps', () => {
    const c: Clip = { id: 't', duration: 1, speed: 0, keys: [0, 0.5, 1], tracks: { legR: { x: [0, 1, 0], py: [0, 0.2, 0] } } };
    expect(sampleJoint(c, 'legR', 0.25, out())).toEqual({ x: 0.5, y: 0, z: 0, py: 0.1 });
    expect(sampleJoint(c, 'legR', 0.75, out()).x).toBeCloseTo(0.5);
    expect(sampleJoint(c, 'legR', 1.25, out()).x).toBeCloseTo(0.5);
    expect(sampleJoint(c, 'head', 0.3, out())).toEqual({ x: 0, y: 0, z: 0, py: 0 });
  });

  it('never produces NaN anywhere in a cycle', () => {
    const o = out();
    for (const c of ZOMBIE_CLIPS) {
      for (let i = 0; i <= 200; i++) {
        for (const j of ['body', 'torso', 'head', 'legR', 'shinR', 'legL', 'shinL', 'armR', 'foreR', 'armL', 'foreL'] as const) {
          sampleJoint(c, j, i / 200, o);
          expect(Number.isFinite(o.x + o.y + o.z + o.py)).toBe(true);
        }
      }
    }
  });
});
