import files from './files.json';

/** Which group a sound plays through (each has its own volume slider). */
export type Bus = 'sfx' | 'ui' | 'ambience' | 'music';

export interface SoundDef {
  bus: Bus;
  /** Volume before the sliders, 0..1. */
  vol: number;
  /** Random pitch spread (±, as a playback rate share). */
  pitch: number;
  /** Heard from where it happens (fades by `range` metres and pans); otherwise as if at Rook. */
  range: number;
  /** At most this many of it at once. */
  max: number;
}

const S = (vol: number, o: Partial<SoundDef> = {}): SoundDef => ({ bus: 'sfx', vol, pitch: 0.08, range: 30, max: 3, ...o });
const UI = (vol: number): SoundDef => ({ bus: 'ui', vol, pitch: 0.02, range: 0, max: 2 });

/**
 * Every sound effect (B29, ADR 0034): how loud, how much it varies, how far it carries. The files
 * (several takes of each) are in `files.json`, built by `tools/audio/build.py` from CC0 packs.
 */
export const SOUNDS = {
  'step-soft': S(0.35, { range: 12, max: 2 }),
  'step-hard': S(0.35, { range: 12, max: 2 }),
  'step-wet': S(0.45, { range: 12, max: 2 }),
  swing: S(0.55, { range: 15 }),
  dodge: S(0.5, { range: 12, max: 1 }),
  hit: S(0.8, { range: 25, max: 4 }),
  hurt: S(0.9, { range: 20, max: 2 }),
  'zombie-idle': S(0.5, { range: 22, max: 6, pitch: 0.12 }),
  'zombie-alert': S(0.6, { range: 28, max: 3, pitch: 0.1 }),
  'zombie-attack': S(0.6, { range: 18, max: 3, pitch: 0.1 }),
  'zombie-death': S(0.65, { range: 25, max: 3, pitch: 0.1 }),
  'brute-roar': S(1, { range: 60, max: 1, pitch: 0.04 }),
  'wall-hit': S(0.6, { range: 35, max: 4 }),
  'wall-break': S(0.9, { range: 50, max: 2 }),
  build: S(0.6, { range: 20, max: 2 }),
  repair: S(0.5, { range: 18, max: 1 }),
  bell: S(0.9, { range: 0, max: 1, pitch: 0 }),
  alarm: S(0.7, { range: 60, max: 1, pitch: 0 }),
  trap: S(0.6, { range: 30, max: 3 }),
  pry: S(0.6, { range: 15, max: 1 }),
  chop: S(0.6, { range: 20, max: 1 }),
  mine: S(0.6, { range: 20, max: 1 }),
  dig: S(0.6, { range: 15, max: 1 }),
  rummage: S(0.5, { range: 12, max: 1 }),
  'crate-land': S(1, { range: 120, max: 1, pitch: 0 }),
  static: S(0.25, { range: 0, max: 1, pitch: 0 }),
  splash: S(0.55, { range: 20, max: 2 }),
  plop: S(0.5, { range: 20, max: 1 }),
  pour: S(0.5, { range: 12, max: 1 }),
  bark: S(0.6, { range: 40, max: 1, pitch: 0.06 }),
  whine: S(0.5, { range: 25, max: 1 }),
  growl: S(0.55, { range: 25, max: 1 }),
  'ui-click': UI(0.5),
  'ui-open': UI(0.5),
  'ui-error': UI(0.6),
  chime: UI(0.55),
  down: S(0.8, { range: 0, max: 1, pitch: 0 }),
} satisfies Record<keyof typeof files.sfx, SoundDef>;

export type SoundId = keyof typeof SOUNDS;
export type LoopId = keyof typeof files.loops;

/** The takes of each effect, and each loop's file (paths under the site root). */
export const SFX_FILES: Record<SoundId, readonly string[]> = files.sfx;
export const LOOP_FILES: Record<LoopId, string> = files.loops;
