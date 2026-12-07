/**
 * The intro's timeline (B65): 45 seconds in six beats, made in the engine. Pure numbers, so the
 * cuts, fades and captions are tested without a renderer.
 */

export type CaptionKey = 'radio' | 'town' | 'dark' | 'van' | 'cabin' | 'mast';

export interface Shot {
  /** The storyboard beat (1–6); beat 2 has two shots: the lit town, then the lights going out. */
  beat: number;
  from: number;
  to: number;
  caption: CaptionKey | null;
  /** The first objective card is up. */
  card?: boolean;
}

export const INTRO_SECONDS = 45;

export const SHOTS: readonly Shot[] = [
  { beat: 1, from: 0, to: 5.5, caption: 'radio' },
  { beat: 2, from: 5.5, to: 13, caption: 'town' },
  { beat: 2, from: 13, to: 20, caption: 'dark' },
  { beat: 3, from: 20, to: 29, caption: 'van' },
  { beat: 4, from: 29, to: 36, caption: 'cabin' },
  { beat: 5, from: 36, to: 41.5, caption: 'mast' },
  { beat: 6, from: 41.5, to: INTRO_SECONDS, caption: null, card: true },
];

/** The cuts between shots that dip through black. */
const CUTS = [20, 29, 36];
/** Half a dip through black at a cut (s). */
const DIP = 0.4;
/** When the game's own light and camera come back, under full black before the card (s). */
export const SWAP_AT = 42.2;

/** The shot at `t` seconds, its index, and how far through it is (0..1). */
export function shotAt(t: number): { shot: Shot; index: number; u: number } {
  const i = Math.max(
    0,
    SHOTS.findIndex((s) => t < s.to),
  );
  const index = t >= INTRO_SECONDS ? SHOTS.length - 1 : i;
  const shot = SHOTS[index] ?? (SHOTS[0] as Shot);
  const u = Math.min(1, Math.max(0, (t - shot.from) / (shot.to - shot.from)));
  return { shot, index, u };
}

/**
 * How black the picture is at `t`: the radio plays on black, the town fades up, each cut dips
 * through black, and the card goes up over full black (the game's light swaps in behind it), then
 * a dimmed picture, which clears as control returns.
 */
export function blackAt(t: number): number {
  if (t < 5) return 1;
  if (t < 5.8) return 1 - (t - 5) / 0.8;
  for (const cut of CUTS) {
    const d = Math.abs(t - cut);
    if (d < DIP) return 1 - d / DIP;
  }
  if (t < 41.5) return 0;
  if (t < 42.1) return (t - 41.5) / 0.6;
  if (t < 42.4) return 1;
  if (t < 42.9) return 1 - ((t - 42.4) / 0.5) * 0.15;
  if (t < 44.4) return 0.85;
  return Math.max(0, 0.85 * (1 - (t - 44.4) / 0.6));
}

/** Lights out between these times, street by street (s). */
const DARK_FROM = 13.5,
  DARK_TO = 19;

/** How many of `groups` light groups have gone out at `t`; with motion reduced, all at once. */
export function lightsOutAt(t: number, groups: number, still: boolean): number {
  if (t < DARK_FROM) return 0;
  if (still) return groups;
  return Math.min(groups, Math.floor(((t - DARK_FROM) / (DARK_TO - DARK_FROM)) * groups) + 1);
}

/** Smooth start and stop (0..1 → 0..1). */
export const ease = (u: number): number => u * u * (3 - 2 * u);

/**
 * Pinewood's shots (the intro plays on Pinewood): the street the town shot pans along, the road the
 * van comes up (B64's bend road, ending before the lot), and the light hour of each beat.
 */
export const PINEWOOD_INTRO = {
  /** The town's lit buildings and lamps are looked for in here (minX, minZ, maxX, maxZ). */
  town: { minX: -72, minZ: -30, maxX: 72, maxZ: 30 },
  /** The town shot pans its focus along x, looking north at the houses from the street. */
  pan: { fromX: -38, toX: -2, z: -10, yaw: 0.16, pitch: 13, distance: 30 },
  /** The van's way, west-bound in its lane (clear of the car parked in the other), to the bend before the cabin's lot. */
  van: [
    [112, -1.8],
    [80, -1.8],
    [53, -1.6],
    [46.5, 5],
    [40.5, 13],
  ] as const,
  hours: { town: 19.3, dark: 19.9, van: 20.1, cabin: 20.3, mast: 20.6 },
} as const;
