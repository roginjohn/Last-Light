import type { Clip } from './clip';

/**
 * Short clips for using things from the pack (B63), played with the off hand (R) so the weapon hand
 * keeps what it holds. Upper body only, so he can eat on the move. They load after startup.
 */
const K = [0, 0.25, 0.6, 0.85, 1];

/** Food to the mouth, two bites. */
const ROOK_EAT: Clip = {
  id: 'rook-eat',
  duration: 0.9,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: K,
  tracks: {
    armR: { x: [0, -1.5, -1.6, -1.5, 0], z: [0, -0.3, -0.3, -0.3, 0] },
    foreR: { x: [0, -1.7, -1.9, -1.7, 0] },
    head: { x: [0, 0.12, 0.05, 0.12, 0] },
  },
};

/** A bottle tipped up, head back. */
const ROOK_DRINK: Clip = {
  id: 'rook-drink',
  duration: 1,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: K,
  tracks: {
    armR: { x: [0, -1.7, -2.1, -2.0, 0], z: [0, -0.25, -0.2, -0.2, 0] },
    foreR: { x: [0, -1.6, -1.3, -1.3, 0] },
    head: { x: [0, -0.1, -0.35, -0.3, 0] },
  },
};

/** Wrapping the weapon arm: the off hand circles the forearm. */
const ROOK_BANDAGE: Clip = {
  id: 'rook-bandage',
  duration: 1.1,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: K,
  tracks: {
    torso: { x: [0, 0.2, 0.22, 0.2, 0] },
    head: { x: [0, 0.35, 0.35, 0.3, 0] },
    armL: { x: [0, -0.9, -0.9, -0.9, 0], z: [0, -0.3, -0.3, -0.3, 0] },
    foreL: { x: [0, -0.8, -0.8, -0.8, 0] },
    armR: { x: [0, -0.8, -1.0, -0.8, 0], z: [0, -0.5, -0.2, -0.5, 0] },
    foreR: { x: [0, -1.0, -0.6, -1.0, 0] },
  },
};

export const USE_CLIPS: readonly Clip[] = [ROOK_EAT, ROOK_DRINK, ROOK_BANDAGE];

/** The clip for using an item of a category, if it has one. */
export const USE_CLIP_BY_CATEGORY: Readonly<Record<string, string>> = {
  food: 'rook-eat',
  water: 'rook-drink',
  medical: 'rook-bandage',
};
