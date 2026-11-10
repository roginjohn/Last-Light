import type { DogJoint } from '../builders/dog';

/** A value over a clip's cycle: base + amp × sin(2π (t / period + phase)). */
export type Wave = readonly [base: number, amp: number, phase: number];

/** One channel per joint: rotations (radians) and, for the body, a height offset (metres). */
type DogChannels = Partial<Record<DogJoint, { rx?: Wave; ry?: Wave; rz?: Wave; y?: Wave }>>;

export interface DogClip {
  id: string;
  /** Seconds per cycle (gaits scale it with speed). */
  period: number;
  joints: DogChannels;
}

const still = (v: number): Wave => [v, 0, 0];
const wag = (amp: number): Wave => [0, amp, 0];

/**
 * Scout's clips (B24): a trot (diagonal pairs), a gallop (front pair then back pair), standing,
 * sitting, lying, barking, eating and a limp that keeps the right foreleg up. Clips are data: the
 * renderer samples and crossfades them (`render/anim/dogPose`).
 */
export const DOG_CLIPS: Readonly<Record<string, DogClip>> = {
  stand: {
    id: 'stand',
    period: 0.7,
    joints: { head: { rx: [0.05, 0.03, 0.25] }, tail: { ry: wag(0.45), rx: still(-0.2) }, body: { y: [0, 0.006, 0] } },
  },
  walk: {
    id: 'walk',
    period: 0.62,
    joints: {
      legFL: { rx: [0, 0.45, 0] },
      legBR: { rx: [0, 0.45, 0] },
      legFR: { rx: [0, 0.45, 0.5] },
      legBL: { rx: [0, 0.45, 0.5] },
      body: { y: [0, 0.015, 0], rz: [0, 0.02, 0.25] },
      head: { rx: [0.08, 0.04, 0.25] },
      tail: { ry: wag(0.25), rx: still(-0.1) },
    },
  },
  run: {
    id: 'run',
    period: 0.4,
    joints: {
      legFL: { rx: [0, 0.8, 0] },
      legFR: { rx: [0, 0.8, 0.08] },
      legBL: { rx: [0, 0.85, 0.5] },
      legBR: { rx: [0, 0.85, 0.58] },
      body: { y: [0.03, 0.05, 0], rx: [0, 0.08, 0.25] },
      head: { rx: [0.2, 0.06, 0.5] },
      tail: { rx: still(0.4) },
      earL: { rx: still(-0.5) },
      earR: { rx: still(-0.5) },
    },
  },
  sit: {
    id: 'sit',
    period: 2.4,
    joints: {
      body: { rx: still(-0.45), y: still(-0.12) },
      legFL: { rx: still(0.45) },
      legFR: { rx: still(0.45) },
      legBL: { rx: still(1.25) },
      legBR: { rx: still(1.25) },
      head: { rx: [-0.25, 0.04, 0] },
      tail: { rx: still(0.9), ry: wag(0.15) },
    },
  },
  lie: {
    id: 'lie',
    period: 3,
    joints: {
      body: { y: still(-0.33), rz: [0, 0.01, 0] },
      legFL: { rx: still(-1.35) },
      legFR: { rx: still(-1.35) },
      legBL: { rx: still(1.35) },
      legBR: { rx: still(1.35) },
      head: { rx: still(0.25) },
      tail: { rx: still(0.5) },
      earL: { rx: still(0.5) },
      earR: { rx: still(0.5) },
    },
  },
  bark: {
    id: 'bark',
    period: 0.36,
    joints: {
      head: { rx: [-0.15, 0.12, 0] },
      jaw: { rx: [0.25, 0.25, 0] },
      body: { y: [0, 0.02, 0.5] },
      tail: { rx: still(-0.5), ry: wag(0.1) },
      earL: { rx: still(-0.3) },
      earR: { rx: still(-0.3) },
    },
  },
  eat: { id: 'eat', period: 0.5, joints: { head: { rx: [0.85, 0.06, 0] }, jaw: { rx: [0.12, 0.12, 0] }, tail: { ry: wag(0.4) } } },
  limp: {
    id: 'limp',
    period: 1.1,
    joints: {
      legFL: { rx: [0, 0.3, 0] },
      legFR: { rx: still(-0.9) },
      legBL: { rx: [0, 0.3, 0.5] },
      legBR: { rx: [0, 0.3, 0] },
      body: { y: [-0.02, 0.03, 0], rz: [0.06, 0.04, 0] },
      head: { rx: still(0.35) },
      tail: { rx: still(0.7) },
      earL: { rx: still(0.4) },
      earR: { rx: still(0.4) },
    },
  },
};

/** Which clip each of Scout's modes plays. */
export const DOG_MODE_CLIP: Readonly<Record<string, string>> = {
  wait: 'sit',
  idle: 'stand',
  sit: 'sit',
  walk: 'walk',
  run: 'run',
  bark: 'bark',
  limp: 'limp',
  rest: 'lie',
  eat: 'eat',
};
