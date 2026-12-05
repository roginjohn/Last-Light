import type { TutorialStep } from '../ui/hud/tutorialTypes';

/**
 * The Pinewood tutorial's steps (B59, ADR 0064): four things taught on the first day, then the first
 * night as the test. Pure: the live wiring turns game events into marks and shows the step this gives.
 *
 * A teach step is done once its mark has been seen, in any order (a player who builds before searching
 * isn't asked to build again). Dusk ends the teaching whatever is left: the night doesn't wait.
 */
const MARKS = ['moved', 'looted', 'crafted', 'built', 'dusk', 'dawn'] as const;
export type Mark = (typeof MARKS)[number];

export type Step = TutorialStep;

const TEACH: readonly (readonly [Step, Mark])[] = [
  ['move', 'moved'],
  ['search', 'looted'],
  ['craft', 'crafted'],
  ['build', 'built'],
];

/** How many teach steps there are (the card counts "Step 2 of 4"). */
export const TEACH_STEPS = TEACH.length;

export function stepOf(seen: ReadonlySet<Mark>, skipped: boolean): Step {
  if (skipped || seen.has('dawn')) return 'done';
  if (seen.has('dusk')) return 'night';
  return TEACH.find(([, mark]) => !seen.has(mark))?.[0] ?? 'ready';
}

/** 1-based index of a teach step, or 0 for the others. */
export function stepNumber(step: Step): number {
  return TEACH.findIndex(([s]) => s === step) + 1;
}

/** How far Rook must walk from where the game started for "move" to count, metres. */
export const MOVE_DISTANCE = 5;

/** Marks from a saved slice: unknown strings (a later build's) are dropped. */
export function marksOf(list: readonly string[]): Set<Mark> {
  return new Set(list.filter((m): m is Mark => (MARKS as readonly string[]).includes(m)));
}
