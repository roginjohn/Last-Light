import type { Clip } from './clip';

const K5 = [0, 0.25, 0.5, 0.75, 1];

/**
 * Zombie locomotion. Leg swing ±0.35 rad on 0.95 m legs gives ~0.65 m steps, two per cycle,
 * hence `speed`. Positive leg x swings the leg back; positive shin x bends the knee.
 */
const ZOMBIE_SHAMBLE: Clip = {
  id: 'zombie-shamble',
  duration: 1.6,
  speed: 0.81,
  keys: K5,
  tracks: {
    body: { py: [0, 0.035, 0, 0.035, 0], z: [0.04, 0, -0.04, 0, 0.04], y: [0.05, 0, -0.05, 0, 0.05] },
    torso: { y: [-0.06, 0, 0.06, 0, -0.06], x: [0.02, -0.02, 0.02, -0.02, 0.02] },
    head: { z: [0.06, 0.02, -0.06, -0.02, 0.06], x: [0.04, -0.03, 0.04, -0.03, 0.04] },
    legR: { x: [-0.35, 0, 0.35, 0.1, -0.35] },
    shinR: { x: [0.05, 0.08, 0.15, 0.55, 0.05] },
    legL: { x: [0.35, 0.1, -0.35, 0, 0.35] },
    shinL: { x: [0.15, 0.55, 0.05, 0.08, 0.15] },
    armR: { x: [0.1, 0.02, -0.1, 0.02, 0.1], z: [0, -0.05, 0, -0.05, 0] },
    armL: { x: [-0.1, 0.02, 0.1, 0.02, -0.1], z: [0, 0.05, 0, 0.05, 0] },
    foreR: { x: [-0.05, 0.05, -0.05, 0.05, -0.05] },
    foreL: { x: [0.05, -0.05, 0.05, -0.05, 0.05] },
  },
};

/** Fast, wide-legged lunge run for Runners (chasing arrives with the AI in B09). */
const ZOMBIE_LURCH: Clip = {
  id: 'zombie-lurch',
  duration: 0.7,
  speed: 3.5,
  keys: K5,
  tracks: {
    body: { py: [0, 0.07, 0, 0.07, 0], z: [0.06, 0, -0.06, 0, 0.06], y: [0.1, 0, -0.1, 0, 0.1] },
    torso: { y: [-0.12, 0, 0.12, 0, -0.12], x: [0.1, 0.05, 0.1, 0.05, 0.1] },
    head: { z: [0.08, 0, -0.08, 0, 0.08] },
    legR: { x: [-0.7, -0.1, 0.6, 0.2, -0.7] },
    shinR: { x: [0.1, 0.2, 0.35, 1.2, 0.1] },
    legL: { x: [0.6, 0.2, -0.7, -0.1, 0.6] },
    shinL: { x: [0.35, 1.2, 0.1, 0.2, 0.35] },
    armR: { x: [0.45, 0.1, -0.35, 0.1, 0.45] },
    armL: { x: [-0.35, 0.1, 0.45, 0.1, -0.35] },
  },
};

/** Standing sway. */
export const ZOMBIE_IDLE: Clip = {
  id: 'zombie-idle',
  duration: 3.2,
  speed: 0,
  keys: K5,
  tracks: {
    body: { z: [0.03, 0, -0.03, 0, 0.03], py: [0, -0.015, 0, -0.015, 0] },
    torso: { x: [0, 0.05, 0, 0.05, 0] },
    head: { z: [-0.1, 0, 0.1, 0, -0.1], x: [0, 0.08, 0, 0.08, 0] },
    armR: { x: [0.05, -0.05, 0.05, -0.05, 0.05] },
    armL: { x: [-0.05, 0.05, -0.05, 0.05, -0.05] },
    shinR: { x: [0.08, 0.08, 0.08, 0.08, 0.08] },
    shinL: { x: [0.08, 0.08, 0.08, 0.08, 0.08] },
  },
};

/** Clips baked into every zombie crowd, in texture order. */
export const ZOMBIE_CLIPS: readonly Clip[] = [ZOMBIE_SHAMBLE, ZOMBIE_LURCH, ZOMBIE_IDLE];
