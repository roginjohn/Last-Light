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

describe('clip library (B07)', () => {
  it('every Rook and zombie clip is valid, with unique ids', async () => {
    const { ROOK_ACTIONS, ROOK_LOCOMOTION } = await import('./rook');
    const { ZOMBIE_ACTIONS, ZOMBIE_CLIPS } = await import('./zombie');
    const all = [...Object.values(ROOK_LOCOMOTION), ...ROOK_ACTIONS, ...ZOMBIE_CLIPS, ...ZOMBIE_ACTIONS];
    const unique = [...new Map(all.map((c) => [c.id, c])).values()];
    for (const c of unique) expect(validateClip(c), c.id).toEqual([]);
    // The plan's list: locomotion, swing, hit, dodge, pry, build, death, and a zombie set.
    const ids = unique.map((c) => c.id);
    for (const id of [
      'rook-idle',
      'rook-walk',
      'rook-run',
      'rook-crouch-walk',
      'rook-dodge',
      'rook-swing',
      'rook-hit',
      'rook-pry',
      'rook-build',
      'rook-death',
    ])
      expect(ids).toContain(id);
    for (const id of ['zombie-shamble', 'zombie-lurch', 'zombie-idle', 'zombie-claw', 'zombie-bang', 'zombie-hit', 'zombie-death'])
      expect(ids).toContain(id);
  });

  it('crowd clips all loop (a crowd instance can only loop)', async () => {
    const { ZOMBIE_CLIPS } = await import('./zombie');
    for (const c of ZOMBIE_CLIPS) expect(c.loop, c.id).not.toBe(false);
  });

  it('one-shots clamp instead of wrapping, and the rules for masks and hold are enforced', () => {
    const shot: Clip = { id: 's', duration: 1, speed: 0, loop: false, keys: [0, 1], tracks: { torso: { x: [0, 1] } } };
    expect(sampleJoint(shot, 'torso', 1.5, out()).x).toBe(1);
    expect(sampleJoint(shot, 'torso', -1, out()).x).toBe(0);
    expect(validateClip(shot)).toEqual([]); // a one-shot need not end where it starts
    expect(validateClip({ ...shot, loop: true, hold: true })).toContain('s: only one-shot clips can hold');
    expect(validateClip({ ...shot, mask: 'upper', tracks: { legR: { x: [0, 1] } } })).toContain(
      "s.legR: an upper-body clip can't move legR",
    );
  });
});
