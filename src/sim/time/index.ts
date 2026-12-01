import type { Content } from '../../content';
import * as v from 'valibot';
import { runOf } from '../run';
import { persist, S } from '../persist';
import type { Simulation } from '../simulation';

/** The four phases of a day (GAME_PLAN §2): scavenge, build, defend, recover. */
export type DayPhase = 'day' | 'dusk' | 'night' | 'dawn';

declare module '../../core/events' {
  interface GameEventMap {
    /** A new phase began (`day` counts from 1; it ticks over when dawn ends). Dawn is the dawn trigger. */
    'time/phase': { phase: DayPhase; day: number };
  }
}

/** Clock hours each phase spans (night runs past midnight: 20:00 → 05:00). */
const SPANS: readonly { phase: DayPhase; from: number; to: number }[] = [
  { phase: 'day', from: 6, to: 18 },
  { phase: 'dusk', from: 18, to: 20 },
  { phase: 'night', from: 20, to: 29 },
  { phase: 'dawn', from: 29, to: 30 },
];

export interface Clock {
  /** Day number, from 1. */
  day(): number;
  phase(): DayPhase;
  /** Seconds left in this phase at normal speed. */
  phaseLeft(): number;
  /** 0..1 through this phase. */
  phaseProgress(): number;
  /** Clock time in hours, 0 ≤ h < 24 (06:00 is the start of day). */
  hour(): number;
  /** 0..1 through the whole cycle, starting at 06:00. */
  cycle(): number;
  /** Phase lengths in seconds, in cycle order (day, dusk, night, dawn). */
  readonly lengths: readonly number[];
  /**
   * Dusk build slow-down hook (B17's build mode turns it on, through a sim command): while any key is on and it's dusk,
   * time runs at `buildSlowdown`. Other phases run at full speed.
   */
  slowdown(key: string, on: boolean): void;
  /** Current speed multiplier (1, or `buildSlowdown` at dusk while slowed). */
  speed(): number;
  /** Jumps to a phase with `left` seconds remaining, optionally on day `day` (testing, `?time=` and `?day=`). Emits the phase event. */
  jumpTo(phase: DayPhase, left?: number, day?: number): void;
  /** Moves the clock on `seconds` within this phase (B38: a fast-travel trip). False, and nothing moves, if the phase would end first. */
  skip(seconds: number): boolean;
}

const clocks = new WeakMap<Simulation, Clock>();

/** The simulation's clock, if one was registered. */
export function getClock(sim: Simulation): Clock | undefined {
  return clocks.get(sim);
}

/**
 * The world clock (B12, BUILD_PLAN.md §6): a fixed-step, deterministic day/night cycle with phase
 * lengths from `content/balance/time.json` (~13.5 min at the defaults). It emits `time/phase` on
 * every change; the night director starts waves at nightfall and stands them down at dawn.
 */
export function registerClock(sim: Simulation, content: Content): Clock {
  const existing = clocks.get(sim);
  if (existing) return existing;
  const T = content.balance.time;
  const lengths = [T.day, T.dusk, T.night, T.dawn];
  const slowers = new Set<string>();
  let index = 0,
    t = 0,
    day = 1;
  const span = () => SPANS[index]!;
  // Custom day length (B39): the day phase × the run's `day`; dusk, night and dawn keep their lengths.
  const len = () => lengths[index]! * (index === 0 ? runOf(sim).day : 1);
  const speed = () => (span().phase === 'dusk' && slowers.size > 0 ? T.buildSlowdown : 1);
  const enter = (i: number) => {
    if (i === 0 && index === SPANS.length - 1) day++; // dawn → day: a new day
    index = i;
    sim.events.emit('time/phase', { phase: span().phase, day });
  };
  const clock: Clock = {
    day: () => day,
    phase: () => span().phase,
    phaseLeft: () => Math.max(0, len() - t),
    phaseProgress: () => Math.min(1, t / len()),
    hour: () => {
      const s = span();
      return (s.from + (s.to - s.from) * clock.phaseProgress()) % 24;
    },
    cycle: () => {
      const total = lengths.reduce((a, b) => a + b, 0);
      return (lengths.slice(0, index).reduce((a, b) => a + b, 0) + Math.min(t, len())) / total;
    },
    lengths,
    slowdown(key, on) {
      if (on) slowers.add(key);
      else slowers.delete(key);
    },
    speed,
    jumpTo(phase, left, onDay) {
      const i = SPANS.findIndex((s) => s.phase === phase);
      if (onDay !== undefined && Number.isInteger(onDay) && onDay >= 1) [day, index] = [onDay, i]; // set first: no day++ on the way
      const L = lengths[i]! * (i === 0 ? runOf(sim).day : 1);
      t = Math.max(0, L - (left ?? L));
      enter(i);
    },
    skip(seconds) {
      if (seconds < 0 || t + seconds >= len()) return false;
      t += seconds;
      return true;
    },
  };
  // Saves (B21): the day, the phase and how far into it.
  persist(sim, {
    key: 'clock',
    schema: v.object({ day: v.pipe(v.number(), v.integer(), v.minValue(1)), phase: v.picklist(SPANS.map((x) => x.phase)), t: S.num }),
    save: () => ({ day, phase: span().phase, t }),
    load: (d) => {
      [day, index, t] = [d.day, SPANS.findIndex((x) => x.phase === d.phase), Math.max(0, d.t)];
      sim.events.emit('time/phase', { phase: span().phase, day });
    },
  });
  sim.addSystem(
    'time/clock',
    (ctx) => {
      t += ctx.dt * speed();
      // A long frame can't skip a phase: at most one change per tick, with the overflow carried.
      if (t < len()) return;
      t -= len();
      enter((index + 1) % SPANS.length);
    },
    -100,
  );
  clocks.set(sim, clock);
  return clock;
}
