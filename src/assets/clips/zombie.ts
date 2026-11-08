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

/** Claw swipes at whatever is in front: alternating arms from the reaching rest pose. Upper body. */
const ZOMBIE_CLAW: Clip = {
  id: 'zombie-claw',
  duration: 0.9,
  speed: 0,
  mask: 'upper',
  keys: K5,
  tracks: {
    torso: { x: [0, 0.15, 0, 0.15, 0], y: [0, 0.25, 0, -0.25, 0] },
    armR: { x: [0, -0.7, 0.3, 0, 0] },
    armL: { x: [0, 0, 0, -0.7, 0] },
    foreR: { x: [0, -0.4, 0, 0, 0] },
    foreL: { x: [0, 0, 0, -0.4, 0] },
  },
};

/** Banging on a wall or gate with both fists. Upper body. */
const ZOMBIE_BANG: Clip = {
  id: 'zombie-bang',
  duration: 0.7,
  speed: 0,
  mask: 'upper',
  keys: K5,
  tracks: {
    torso: { x: [0, -0.15, 0.25, 0.1, 0] },
    head: { x: [0, -0.1, 0.15, 0.05, 0] },
    armR: { x: [0, -0.8, 0.4, 0.1, 0] },
    armL: { x: [0, -0.8, 0.4, 0.1, 0] },
    foreR: { x: [0, -0.6, 0, 0, 0] },
    foreL: { x: [0, -0.6, 0, 0, 0] },
  },
};

/** Hit reaction (stagger proper arrives with combat in B08). */
const ZOMBIE_HIT: Clip = {
  id: 'zombie-hit',
  duration: 0.35,
  speed: 0,
  loop: false,
  mask: 'upper',
  keys: [0, 0.25, 0.6, 1],
  tracks: {
    torso: { x: [0, -0.4, -0.15, 0] },
    head: { x: [0, -0.5, -0.1, 0] },
    armR: { x: [0, 0.4, 0.15, 0] },
    armL: { x: [0, 0.4, 0.15, 0] },
  },
};

/** Pitches forward onto the ground and stays there. */
const ZOMBIE_DEATH: Clip = {
  id: 'zombie-death',
  duration: 1.0,
  speed: 0,
  loop: false,
  hold: true,
  keys: [0, 0.25, 0.5, 0.75, 1],
  tracks: {
    body: { py: [0, -0.2, -0.55, -0.82, -0.86] },
    torso: { x: [0, 0.35, 0.8, 1.2, 1.35] },
    head: { x: [0, 0.2, 0.3, 0.1, 0] },
    legR: { x: [0, 0.2, 0.6, 1.0, 1.15] },
    shinR: { x: [0, 0.4, 0.9, 0.5, 0.2] },
    legL: { x: [0, 0.15, 0.55, 0.95, 1.1] },
    shinL: { x: [0, 0.5, 1.0, 0.6, 0.25] },
    armR: { x: [0, 0.4, 0.9, 1.1, 1.15] },
    armL: { x: [0, 0.3, 0.8, 1.05, 1.1] },
  },
};

/** Lying still where it fell: the death clip's last pose as a loop, for corpses in the crowd (B08). */
const ZOMBIE_DEAD: Clip = {
  id: 'zombie-dead',
  duration: 1,
  speed: 0,
  keys: [0, 1],
  tracks: Object.fromEntries(
    Object.entries(ZOMBIE_DEATH.tracks).map(([joint, track]) => [
      joint,
      Object.fromEntries(Object.entries(track).map(([ch, v]) => [ch, [v.at(-1) ?? 0, v.at(-1) ?? 0]])),
    ]),
  ),
};

/** Looping clips baked into every zombie crowd, in texture order (crowd instances can only loop). */
export const ZOMBIE_CLIPS: readonly Clip[] = [ZOMBIE_SHAMBLE, ZOMBIE_LURCH, ZOMBIE_IDLE, ZOMBIE_CLAW, ZOMBIE_BANG, ZOMBIE_DEAD];
/** Actions hero zombies (CPU-posed, nearest to the player) can also play. */
export const ZOMBIE_ACTIONS: readonly Clip[] = [ZOMBIE_CLAW, ZOMBIE_BANG, ZOMBIE_HIT, ZOMBIE_DEATH];
/** Wandering zombies (≤ ~1.5 m/s) stay on the shamble, matching their crowd instances; chasers (B09) lurch. */
export const ZOMBIE_LOCOMOTION = { idle: ZOMBIE_IDLE, walk: ZOMBIE_SHAMBLE, run: ZOMBIE_LURCH, runFrom: 2.4, runFull: 3.4 };
