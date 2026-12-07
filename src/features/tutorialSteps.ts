import type { TutorialStep } from '../ui/hud/tutorialTypes';

/**
 * Tutorial 2.0's steps (B65, ADR 0070): Days 1–3 of a Pinewood game. Pure: the live wiring turns game
 * events into marks and shows the step this gives.
 *
 * - **Day 1** teaches moving, searching, switching weapons, a fight, eating and drinking, crafting
 *   and repairing the gate, then waits for dusk (`prep`). Dusk ends the teaching whatever is left: the
 *   night doesn't wait. The first night is the test.
 * - **Day 2** teaches Scout's commands and where water comes from, then leaves the afternoon free.
 * - **Day 3** sets a waypoint on the first relay mast: the campaign's goal. The tutorial ends there,
 *   or when Day 4 starts.
 *
 * A step is done once its marks have all been seen, in any order (a player who crafts before
 * searching isn't asked to craft again).
 */
const MARKS = [
  'moved',
  'searched',
  'equipped',
  'fought',
  'ate',
  'drank',
  'crafted',
  'gate',
  'dusk',
  'dawn',
  'follow',
  'stay',
  'guard',
  'sipped',
  'refilled',
  'mast',
] as const;
export type Mark = (typeof MARKS)[number];

export type Step = TutorialStep;

type Teach = readonly (readonly [Step, readonly Mark[]])[];

/** Each day's teach steps, in order, and the marks that finish them. */
const DAYS: readonly Teach[] = [
  [
    ['move', ['moved']],
    ['search', ['searched']],
    ['equip', ['equipped']],
    ['fight', ['fought']],
    ['eat', ['ate', 'drank']],
    ['craft', ['crafted']],
    ['gate', ['gate']],
  ],
  [
    ['scout', ['follow', 'stay', 'guard']],
    ['water', ['sipped', 'refilled']],
  ],
  [['mast', ['mast']]],
];

const done = (seen: ReadonlySet<Mark>, marks: readonly Mark[]) => marks.every((m) => seen.has(m));
const firstLeft = (seen: ReadonlySet<Mark>, teach: Teach): Step | undefined => teach.find(([, marks]) => !done(seen, marks))?.[0];

/** The step for the marks seen on the tutorial's `day` (1 = the day it started). */
export function stepOf(seen: ReadonlySet<Mark>, day: number, skipped: boolean): Step {
  if (skipped || seen.has('mast') || day > DAYS.length) return 'done';
  if (day <= 1) return seen.has('dusk') ? 'night' : (firstLeft(seen, DAYS[0] ?? []) ?? 'prep');
  if (day === 2) return firstLeft(seen, DAYS[1] ?? []) ?? 'free';
  return 'mast';
}

/** Where a step sits among its day's teach steps (1-based), or 0 for the others; and how many there are. */
export function stepNumber(step: Step): { day: number; number: number; of: number } {
  for (const [i, teach] of DAYS.entries()) {
    const n = teach.findIndex(([s]) => s === step);
    if (n >= 0) return { day: i + 1, number: n + 1, of: teach.length };
  }
  return { day: 0, number: 0, of: 0 };
}

/** How many of a step's marks are done, and how many it has (eat and drink: 2; Scout's commands: 3). */
export function partsOf(step: Step, seen: ReadonlySet<Mark>): { parts: number; of: number } {
  const marks = DAYS.flat().find(([s]) => s === step)?.[1] ?? [];
  return { parts: marks.filter((m) => seen.has(m)).length, of: marks.length };
}

/** How far Rook must walk from where the game started for "move" to count, metres. */
export const MOVE_DISTANCE = 5;

/** B59's marks, renamed for Tutorial 2.0: a save made mid-tutorial carries on at the matching step. */
const RENAMED: Readonly<Record<string, Mark>> = { looted: 'searched', built: 'gate' };

/** Marks from a saved slice: B59's are renamed, unknown strings (a later build's) are dropped. */
export function marksOf(list: readonly string[]): Set<Mark> {
  const out = new Set<Mark>();
  for (const raw of list) {
    const m = RENAMED[raw] ?? raw;
    if ((MARKS as readonly string[]).includes(m)) out.add(m as Mark);
  }
  return out;
}
