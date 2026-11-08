import type { Clip } from './clip';

/**
 * Rook's clip library (B07, BUILD_PLAN.md §5.3). Offsets on the rest pose, in radians (py in m).
 * Conventions: positive leg x swings the leg back, positive shin x bends the knee, negative arm x
 * raises the arm forward, positive torso/head x leans forward. Index R is −x, L is +x; the weapon
 * hand is L (the crowbar socket).
 */
const K5 = [0, 0.25, 0.5, 0.75, 1];
const flat = (v: number) => [v, v, v, v, v];

const ROOK_IDLE: Clip = {
  id: 'rook-idle',
  duration: 3.2,
  speed: 0,
  keys: K5,
  tracks: {
    body: { py: [0, -0.01, 0, -0.01, 0] },
    torso: { x: [0, 0.02, 0, 0.02, 0] },
    head: { y: [0, 0.1, 0, -0.1, 0], x: [0, 0.03, 0, 0.03, 0] },
    armR: { x: [0.02, -0.02, 0.02, -0.02, 0.02] },
    armL: { x: [-0.02, 0.02, -0.02, 0.02, -0.02] },
  },
};

/** ±0.4 rad strides on 0.95 m legs: ~0.74 m steps, two per cycle. */
export const ROOK_WALK: Clip = {
  id: 'rook-walk',
  duration: 1.1,
  speed: 1.35,
  keys: K5,
  tracks: {
    body: { py: [0, 0.04, 0, 0.04, 0], z: [0.02, 0, -0.02, 0, 0.02] },
    torso: { y: [0.06, 0, -0.06, 0, 0.06], x: flat(0.04) },
    head: { y: [-0.04, 0, 0.04, 0, -0.04] },
    legR: { x: [-0.4, 0, 0.4, 0, -0.4] },
    shinR: { x: [0.05, 0.1, 0.2, 0.7, 0.05] },
    legL: { x: [0.4, 0, -0.4, 0, 0.4] },
    shinL: { x: [0.2, 0.7, 0.05, 0.1, 0.2] },
    armR: { x: [0.35, 0, -0.35, 0, 0.35] },
    armL: { x: [-0.35, 0, 0.35, 0, -0.35] },
    foreR: { x: [-0.1, -0.2, -0.3, -0.2, -0.1] },
    foreL: { x: [-0.3, -0.2, -0.1, -0.2, -0.3] },
  },
};

const ROOK_RUN: Clip = {
  id: 'rook-run',
  duration: 0.7,
  speed: 3.7,
  keys: K5,
  tracks: {
    body: { py: [0, 0.08, 0, 0.08, 0], z: [0.03, 0, -0.03, 0, 0.03] },
    torso: { x: flat(0.25), y: [0.12, 0, -0.12, 0, 0.12] },
    head: { x: flat(-0.12) },
    legR: { x: [-0.75, -0.1, 0.6, 0.2, -0.75] },
    shinR: { x: [0.1, 0.3, 0.4, 1.4, 0.1] },
    legL: { x: [0.6, 0.2, -0.75, -0.1, 0.6] },
    shinL: { x: [0.4, 1.4, 0.1, 0.3, 0.4] },
    armR: { x: [0.7, 0, -0.7, 0, 0.7] },
    armL: { x: [-0.7, 0, 0.7, 0, -0.7] },
    foreR: { x: flat(-0.9) },
    foreL: { x: flat(-0.9) },
  },
};

const CROUCH = { py: -0.28, leg: -0.9, shin: 1.15, torso: 0.3 };

const ROOK_CROUCH_IDLE: Clip = {
  id: 'rook-crouch-idle',
  duration: 2.4,
  speed: 0,
  keys: K5,
  tracks: {
    body: { py: [CROUCH.py, CROUCH.py - 0.01, CROUCH.py, CROUCH.py - 0.01, CROUCH.py] },
    torso: { x: flat(CROUCH.torso) },
    head: { x: flat(-0.2), y: [0, 0.15, 0, -0.15, 0] },
    legR: { x: flat(CROUCH.leg) },
    shinR: { x: flat(CROUCH.shin) },
    legL: { x: flat(CROUCH.leg) },
    shinL: { x: flat(CROUCH.shin) },
    armR: { x: flat(-0.25) },
    armL: { x: flat(-0.25) },
    foreR: { x: flat(-0.5) },
    foreL: { x: flat(-0.5) },
  },
};

const ROOK_CROUCH_WALK: Clip = {
  id: 'rook-crouch-walk',
  duration: 1.4,
  speed: 0.8,
  keys: K5,
  tracks: {
    body: { py: [CROUCH.py, CROUCH.py + 0.02, CROUCH.py, CROUCH.py + 0.02, CROUCH.py] },
    torso: { x: flat(CROUCH.torso + 0.05), y: [0.05, 0, -0.05, 0, 0.05] },
    head: { x: flat(-0.25) },
    legR: { x: [CROUCH.leg - 0.3, CROUCH.leg, CROUCH.leg + 0.3, CROUCH.leg, CROUCH.leg - 0.3] },
    shinR: { x: [CROUCH.shin, CROUCH.shin, CROUCH.shin + 0.1, CROUCH.shin + 0.35, CROUCH.shin] },
    legL: { x: [CROUCH.leg + 0.3, CROUCH.leg, CROUCH.leg - 0.3, CROUCH.leg, CROUCH.leg + 0.3] },
    shinL: { x: [CROUCH.shin + 0.1, CROUCH.shin + 0.35, CROUCH.shin, CROUCH.shin, CROUCH.shin + 0.1] },
    armR: { x: [-0.1, -0.25, -0.4, -0.25, -0.1] },
    armL: { x: [-0.4, -0.25, -0.1, -0.25, -0.4] },
    foreR: { x: flat(-0.5) },
    foreL: { x: flat(-0.5) },
  },
};

/** A low forward dive-roll; starts and ends at the rest pose so it blends in and out cleanly. */
const ROOK_DODGE: Clip = {
  id: 'rook-dodge',
  duration: 0.36,
  speed: 0,
  loop: false,
  keys: [0, 0.2, 0.5, 0.8, 1],
  tracks: {
    body: { py: [0, -0.25, -0.45, -0.2, 0] },
    torso: { x: [0, 0.6, 1.0, 0.5, 0] },
    head: { x: [0, 0.3, 0.5, 0.2, 0] },
    legR: { x: [0, -0.6, -1.1, -0.4, 0] },
    shinR: { x: [0, 0.9, 1.6, 0.7, 0] },
    legL: { x: [0, -0.4, -0.9, -0.5, 0] },
    shinL: { x: [0, 1.0, 1.7, 0.8, 0] },
    armR: { x: [0, -0.8, -1.2, -0.4, 0] },
    armL: { x: [0, -0.8, -1.2, -0.4, 0] },
  },
};

/** Overhead crowbar swing with the weapon hand: wind-up, strike, follow-through. Upper body only. */
const ROOK_SWING: Clip = {
  id: 'rook-swing',
  duration: 0.55,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: [0, 0.3, 0.5, 0.75, 1],
  tracks: {
    torso: { y: [0, 0.4, -0.3, -0.5, 0], x: [0, -0.05, 0.15, 0.25, 0] },
    head: { y: [0, -0.2, 0.15, 0.25, 0] },
    armL: { x: [0, -2.3, -1.0, 0.5, 0], z: [0, 0.3, 0.1, -0.2, 0] },
    foreL: { x: [0, -0.5, -0.1, 0, 0] },
    armR: { x: [0, 0.3, -0.2, -0.3, 0] },
  },
};

/** Hit reaction: a sharp flinch back. Upper body only, so it can play while running. */
const ROOK_HIT: Clip = {
  id: 'rook-hit',
  duration: 0.35,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: [0, 0.25, 0.6, 1],
  tracks: {
    torso: { x: [0, -0.35, -0.15, 0] },
    head: { x: [0, -0.4, -0.1, 0] },
    armR: { x: [0, 0.25, 0.1, 0] },
    armL: { x: [0, 0.25, 0.1, 0] },
  },
};

/** Prying a crate or trunk open with both hands: a crouched rocking pull. */
const ROOK_PRY: Clip = {
  id: 'rook-pry',
  duration: 1.2,
  speed: 0,
  keys: K5,
  tracks: {
    body: { py: [-0.12, -0.16, -0.12, -0.16, -0.12] },
    torso: { x: [0.45, 0.6, 0.45, 0.6, 0.45] },
    head: { x: flat(0.2) },
    legR: { x: flat(-0.3) },
    shinR: { x: flat(0.5) },
    legL: { x: flat(-0.3) },
    shinL: { x: flat(0.5) },
    armR: { x: [-1.0, -0.7, -1.0, -0.7, -1.0] },
    armL: { x: [-1.0, -0.7, -1.0, -0.7, -1.0] },
    foreR: { x: [-0.6, -0.2, -0.6, -0.2, -0.6] },
    foreL: { x: [-0.6, -0.2, -0.6, -0.2, -0.6] },
  },
};

/** Hammering at a wall or barricade with the weapon hand. Upper body only. */
const ROOK_BUILD: Clip = {
  id: 'rook-build',
  duration: 0.8,
  speed: 0,
  mask: 'upper',
  keys: K5,
  tracks: {
    torso: { x: [0.3, 0.25, 0.4, 0.32, 0.3] },
    armL: { x: [-1.4, -2.1, -0.8, -1.2, -1.4] },
    foreL: { x: [-0.6, -0.9, -0.1, -0.4, -0.6] },
    armR: { x: flat(-0.8) },
    foreR: { x: flat(-0.4) },
  },
};

/** Collapse backwards and stay down. */
const ROOK_DEATH: Clip = {
  id: 'rook-death',
  duration: 1.2,
  speed: 0,
  loop: false,
  hold: true,
  keys: [0, 0.2, 0.45, 0.7, 1],
  tracks: {
    body: { py: [0, -0.1, -0.5, -0.8, -0.85] },
    torso: { x: [0, -0.2, -0.6, -1.2, -1.45] },
    head: { x: [0, -0.2, -0.4, -0.3, -0.2] },
    legR: { x: [0, -0.3, -0.9, -1.3, -1.4] },
    shinR: { x: [0, 0.5, 1.0, 0.6, 0.3] },
    legL: { x: [0, -0.2, -0.8, -1.2, -1.35] },
    shinL: { x: [0, 0.6, 1.1, 0.7, 0.4] },
    armR: { x: [0, -0.5, -1.5, -2.2, -2.4] },
    armL: { x: [0, -0.4, -1.3, -2.0, -2.3] },
  },
};

/** One-shot and looping actions Rook can play over locomotion. */
export const ROOK_ACTIONS: readonly Clip[] = [ROOK_DODGE, ROOK_SWING, ROOK_HIT, ROOK_PRY, ROOK_BUILD, ROOK_DEATH];
export const ROOK_LOCOMOTION = {
  idle: ROOK_IDLE,
  walk: ROOK_WALK,
  run: ROOK_RUN,
  crouchIdle: ROOK_CROUCH_IDLE,
  crouchWalk: ROOK_CROUCH_WALK,
};
