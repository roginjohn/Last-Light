import type { Difficulty } from '../../core/difficulty';
import type { Bands } from './harness';

/**
 * Target bands for the campaign harness (B57, ADR 0062), by difficulty: what a typical player (the
 * `TYPICAL` profile) should see over 100 seeded campaigns. The balance report lists where each
 * preset lands; the harness test fails if a change to the content moves one out.
 */
export const BANDS: Readonly<Record<Difficulty, Bands>> = {
  easy: {
    cleanWin: [0.75, 1],
    rescued: [0.98, 1],
    medianNight: [9, 14],
    earlyHeld: [0.55, 1],
    finalDown: [0, 0.25],
  },
  normal: {
    cleanWin: [0.35, 0.7],
    rescued: [0.95, 1],
    medianNight: [10, 16],
    earlyHeld: [0.45, 0.9],
    midHeld: [0.1, 0.6],
    bigBreached: [0.5, 1],
    finalDown: [0.25, 0.65],
    downs: [0, 1],
  },
  hard: {
    cleanWin: [0.1, 0.45],
    rescued: [0.9, 1],
    medianNight: [11, 20],
    earlyHeld: [0.3, 0.8],
    finalDown: [0.4, 0.9],
  },
};
