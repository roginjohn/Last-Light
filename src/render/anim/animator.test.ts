import { describe, expect, it } from 'vitest';
import { JOINT_NAMES } from '../../assets';
import { ROOK_ACTIONS, ROOK_LOCOMOTION, ROOK_WALK } from '../../assets/clips/rook';
import { ZOMBIE_ACTIONS, ZOMBIE_LOCOMOTION } from '../../assets/clips/zombie';
import { Animator } from './animator';

const j = (name: (typeof JOINT_NAMES)[number], c = 0) => JOINT_NAMES.indexOf(name) * 4 + c;
const rook = () => new Animator(ROOK_LOCOMOTION, ROOK_ACTIONS);

/** Runs `seconds` at a fine step and returns the largest change of any pose value in one step. */
function maxStep(a: Animator, seconds: number, dt = 0.001): number {
  let prev = Float32Array.from(a.pose),
    worst = 0;
  for (let t = 0; t < seconds; t += dt) {
    const pose = a.update(dt);
    for (let i = 0; i < pose.length; i++) {
      expect(Number.isFinite(pose[i]!)).toBe(true);
      worst = Math.max(worst, Math.abs(pose[i]! - prev[i]!));
    }
    prev = Float32Array.from(pose);
  }
  return worst;
}

describe('Animator (B07)', () => {
  it('blends every transition without popping: halving the time step halves every per-step change', () => {
    // A continuous pose changes ~rate × dt per step, so halving dt halves the biggest step.
    // A pop (a jump) is the same size at any dt. So: worst step at dt/2 ≈ half the worst at dt.
    const script: [string, (a: Animator) => void, number][] = [
      ['idle', (a) => a.setLocomotion(0, false), 0.5],
      ['walk', (a) => a.setLocomotion(3.8, false), 1],
      ['sprint', (a) => a.setLocomotion(6.2, false), 1],
      ['stop dead', (a) => a.setLocomotion(0, false), 0.6],
      ['crouch', (a) => a.setLocomotion(0, true), 0.6],
      ['crouch-walk', (a) => a.setLocomotion(1.8, true), 1],
      ['stand + dodge', (a) => (a.setLocomotion(3.8, false), a.play('rook-dodge', 0.05)), 0.6],
      ['swing while running', (a) => (a.setLocomotion(6.2, false), a.play('rook-swing')), 0.8],
      ['hit mid-swing', (a) => (a.play('rook-swing'), a.play('rook-hit')), 0.6],
      ['pry', (a) => (a.setLocomotion(0, false), a.play('rook-pry')), 1.5],
      ['build interrupts pry', (a) => a.play('rook-build'), 1.5],
      ['stop', (a) => a.stop(), 0.5],
      ['death', (a) => a.play('rook-death'), 2],
    ];
    const coarse = rook(),
      fine = rook();
    coarse.update(0);
    fine.update(0);
    for (const [name, step, seconds] of script) {
      step(coarse);
      step(fine);
      const big = maxStep(coarse, seconds, 0.002),
        small = maxStep(fine, seconds, 0.001);
      expect(small, name).toBeLessThan(big * 0.6 + 1e-4);
      expect(small, name).toBeLessThan(0.05); // and small in absolute terms: < 50 rad/s
    }
  });

  it('that check really catches a pop (a deliberate half-cycle jump mid-walk)', () => {
    const walkWithJump = (dt: number) => {
      const a = rook();
      a.setLocomotion(3.8, false);
      a.snap();
      maxStep(a, 0.3, dt);
      a.setPhase(a.locomotionPhase + 0.5); // the legs jump to the other stride
      return maxStep(a, 0.01, dt);
    };
    expect(walkWithJump(0.001)).toBeGreaterThan(walkWithJump(0.002) * 0.6 + 1e-4);
  });

  it('every action plays: it shows in the pose, one-shots finish, death holds', () => {
    for (const clip of ROOK_ACTIONS) {
      const a = rook();
      a.update(0.016);
      const before = Float32Array.from(a.pose);
      a.play(clip.id);
      expect(a.action).toBe(clip.id);
      for (let t = 0; t < clip.duration * 0.5; t += 0.016) a.update(0.016);
      const moved = a.pose.some((v, i) => Math.abs(v - before[i]!) > 0.05);
      expect(moved, clip.id).toBe(true);
      for (let t = 0; t < clip.duration + 1; t += 0.016) a.update(0.016);
      if (clip.loop === false && !clip.hold) expect(a.action, clip.id).toBeNull();
      else expect(a.action, clip.id).toBe(clip.id);
    }
    expect(() => rook().play('moonwalk')).toThrow(/Unknown clip/);
  });

  it('walking one stride takes exactly one cycle (feet planted, phase follows distance)', () => {
    const a = rook();
    a.setLocomotion(ROOK_WALK.speed, false);
    a.snap();
    a.setPhase(0);
    const stride = ROOK_WALK.speed * ROOK_WALK.duration;
    for (let d = 0; d < stride - 1e-9; d += ROOK_WALK.speed * 0.01) a.update(0.01);
    expect(Math.min(a.locomotionPhase, 1 - a.locomotionPhase)).toBeLessThan(0.02);
  });

  it('an upper-body action leaves the legs to locomotion', () => {
    const a = rook();
    a.setLocomotion(3.8, false);
    a.snap();
    const b = rook();
    b.setLocomotion(3.8, false);
    b.snap();
    b.play('rook-swing', 0.01);
    for (let i = 0; i < 10; i++) {
      a.update(0.02);
      b.update(0.02);
    }
    expect(b.pose[j('legR')]).toBeCloseTo(a.pose[j('legR')]!, 5);
    expect(b.pose[j('armL')]).not.toBeCloseTo(a.pose[j('armL')]!, 2);
  });

  it('looks at a target with the head, clamped to a natural range', () => {
    const a = rook();
    a.lookAt(3);
    for (let i = 0; i < 100; i++) a.update(0.016);
    expect(a.pose[j('head', 1)]).toBeGreaterThan(0.8);
    expect(a.pose[j('head', 1)]).toBeLessThan(1.0);
  });

  it('wandering zombies stay on the shamble (matching the crowd); chasers lurch', () => {
    const z = new Animator(ZOMBIE_LOCOMOTION, ZOMBIE_ACTIONS);
    const sample = (speed: number) => {
      z.setLocomotion(speed, false);
      z.snap();
      z.setPhase(0);
      return Float32Array.from(z.update(0));
    };
    const shamble = sample(0.81);
    expect(sample(1.47)).toEqual(shamble); // runner wander speed: pure shamble
    expect(sample(3.5)).not.toEqual(shamble);
  });

  it('reset makes a pooled animator like new', () => {
    const a = rook();
    a.setLocomotion(6, true);
    a.play('rook-death');
    for (let i = 0; i < 50; i++) a.update(0.02);
    a.reset();
    expect(a.action).toBeNull();
    const fresh = rook();
    expect(a.update(0)).toEqual(fresh.update(0));
  });
});
