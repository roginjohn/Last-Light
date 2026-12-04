import type { Content } from '../content';
import { dayKey, pickChallenges, weekKey, type Challenge } from '../sim/journal/challenges';
import { addToAccount } from './account';

type Rules = NonNullable<Content['balance']['journal']>['challenges'];

/**
 * The account's challenges (B53, GAME_PLAN §16): 3 daily and 2 weekly, the same on every map and in
 * every game, counted across them. They live in the browser (`last-light:challenges`), not in a save,
 * and work offline: each day's and week's picks come from the date alone. A new day (or week) starts
 * its challenges from nothing. One done is claimed at once: its cosmetic goes to the account.
 */
interface Stored {
  day: string;
  week: string;
  /** Progress by challenge id, for the current day's and week's picks. */
  progress: Record<string, number>;
  done: string[];
}

const CHALLENGES_KEY = 'last-light:challenges';

/** One challenge as the Journal shows it. */
export interface ChallengeView {
  challenge: Challenge;
  progress: number;
  done: boolean;
}

export interface ChallengeBoard {
  day: string;
  week: string;
  daily: ChallengeView[];
  weekly: ChallengeView[];
}

function read(storage: Storage | null): Stored | null {
  try {
    const raw = JSON.parse(storage?.getItem(CHALLENGES_KEY) ?? 'null') as Partial<Stored> | null;
    if (!raw || typeof raw !== 'object' || typeof raw.day !== 'string' || typeof raw.week !== 'string') return null;
    const progress: Record<string, number> = {};
    for (const [k, n] of Object.entries(raw.progress ?? {})) if (typeof n === 'number' && Number.isFinite(n) && n > 0) progress[k] = n;
    const done = Array.isArray(raw.done) ? raw.done.filter((x): x is string => typeof x === 'string') : [];
    return { day: raw.day, week: raw.week, progress, done };
  } catch {
    return null;
  }
}

function write(storage: Storage | null, s: Stored): void {
  try {
    storage?.setItem(CHALLENGES_KEY, JSON.stringify(s));
  } catch {
    /* storage refused: progress lives until the page closes */
  }
}

/** The stored state for `now`: a new day clears the daily picks' progress, a new week the weekly. */
function current(storage: Storage | null, rules: Rules, now: Date): { s: Stored; daily: Challenge[]; weekly: Challenge[] } {
  const day = dayKey(now),
    week = weekKey(now);
  const daily = pickChallenges(rules, 'daily', day);
  const weekly = pickChallenges(rules, 'weekly', week);
  const old = read(storage);
  const keep = new Set([...(old?.day === day ? daily : []), ...(old?.week === week ? weekly : [])].map((c) => c.id));
  const s: Stored = {
    day,
    week,
    progress: Object.fromEntries(Object.entries(old?.progress ?? {}).filter(([k]) => keep.has(k))),
    done: (old?.done ?? []).filter((k) => keep.has(k)),
  };
  return { s, daily, weekly };
}

/** Today's and this week's challenges with their progress. */
export function challengeBoard(storage: Storage | null, rules: Rules, now: Date): ChallengeBoard {
  const { s, daily, weekly } = current(storage, rules, now);
  const view = (c: Challenge): ChallengeView => ({
    challenge: c,
    progress: Math.min(c.target, s.progress[c.id] ?? 0),
    done: s.done.includes(c.id),
  });
  return { day: s.day, week: s.week, daily: daily.map(view), weekly: weekly.map(view) };
}

/**
 * A track moved by `add`: every current challenge counting it moves too. Returns the ones it finished
 * (their cosmetics are added to the account).
 */
export function recordChallenge(storage: Storage | null, rules: Rules, track: string, add: number, now: Date): Challenge[] {
  if (add <= 0) return [];
  const { s, daily, weekly } = current(storage, rules, now);
  const finished: Challenge[] = [];
  let changed = false;
  for (const c of [...daily, ...weekly]) {
    if (c.track !== track || s.done.includes(c.id)) continue;
    const now = Math.min(c.target, (s.progress[c.id] ?? 0) + add);
    s.progress[c.id] = now;
    changed = true;
    if (now >= c.target) {
      s.done.push(c.id);
      finished.push(c);
    }
  }
  if (changed) write(storage, s);
  if (finished.length) addToAccount(storage, { cosmetics: finished.map((c) => c.reward) });
  return finished;
}
