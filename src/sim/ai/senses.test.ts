import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../content';
import { CollisionWorld } from '../collision';
import { canSee, chooseTarget, NoiseBoard, type SensedPoint } from './senses';

const AI = CONTENT.balance.ai;
const deg = (d: number) => (d * Math.PI) / 180;

describe('senses (B09)', () => {
  const open = new CollisionWorld();
  it('sees within range and cone, not behind', () => {
    expect(canSee(open, AI, 0, 0, 0, 14, deg(140), 0, 10, false)).toBe(true); // ahead (+z)
    expect(canSee(open, AI, 0, 0, 0, 14, deg(140), 0, -10, false)).toBe(false); // behind
    expect(canSee(open, AI, 0, 0, 0, 14, deg(140), 0, 20, false)).toBe(false); // too far
  });
  it('notices anything very close from any side', () => {
    expect(canSee(open, AI, 0, 0, 0, 14, deg(140), 0, -AI.awareRadius * 0.9, false)).toBe(true);
  });
  it('crouching shortens sight; walls block it', () => {
    expect(canSee(open, AI, 0, 0, 0, 14, deg(140), 0, 10, true)).toBe(false); // 10 m > 14 × 0.55
    const walled = new CollisionWorld();
    walled.addBox({ x: 0, z: 5, hw: 3, hd: 0.2, rot: 0 });
    expect(canSee(walled, AI, 0, 0, 0, 14, deg(140), 0, 10, false)).toBe(false);
  });
  it('hears the newest noise inside both the noise radius and its hearing range', () => {
    const b = new NoiseBoard(4);
    const out: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
    b.emit(10, 0, 8, 1); // too far for its own radius
    expect(b.heard(0, 0, 22, 1.5, AI.memory, out)).toBe(false);
    b.emit(5, 0, 8, 2);
    b.emit(-4, 0, 8, 3);
    expect(b.heard(0, 0, 22, 3.5, AI.memory, out)).toBe(true);
    expect([out.x, out.time]).toEqual([-4, 3]);
    expect(b.heard(0, 0, 3, 3.5, AI.memory, out)).toBe(false); // hearing range 3 m
    expect(b.heard(0, 0, 22, 3 + AI.memory + 1, AI.memory, out)).toBe(false); // forgotten
  });
});

describe('utility targeting with hysteresis (B09)', () => {
  const noise = (age: number, dist: number): SensedPoint => ({ x: 0, z: 0, time: 10 - age, dist, range: 8 });
  it('prefers a player in sight over a noise, and a fresh noise over a long-gone player', () => {
    expect(chooseTarget(AI, 10, true, 10, 8, 14, noise(0, 1), 0)).toBe(1);
    expect(chooseTarget(AI, 10, false, 10 - AI.memory * 0.9, 8, 14, noise(0, 1), 0)).toBe(2);
    expect(chooseTarget(AI, 10, false, -100, 8, 14, null, 1)).toBe(0); // nothing left: wander
  });
  it('sticks with the current target when the alternatives are about equal', () => {
    const seenAt = 10 - AI.memory * 0.5; // remembered player scores 0.3
    const near = noise(AI.memory * 0.4, 0); // noise scores 0.3 as well
    expect(chooseTarget(AI, 10, false, seenAt, 8, 14, near, 1)).toBe(1);
    expect(chooseTarget(AI, 10, false, seenAt, 8, 14, near, 2)).toBe(2);
  });
});
