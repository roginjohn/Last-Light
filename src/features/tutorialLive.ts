import * as v from 'valibot';
import type { FeatureContext } from '../app/featureModule';
import { persist } from '../sim/persist';
import { getClock } from '../sim/time';
import { EN_TUTORIAL as T } from '../ui/strings/enTutorial';
import { marksOf, MOVE_DISTANCE, stepNumber, stepOf, TEACH_STEPS, type Mark } from './tutorialSteps';

/** The account remembers a finished or skipped tutorial, so a new game doesn't start it again (Help replays it). */
const TUTORIAL_KEY = 'last-light:tutorial';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const SLICE = v.object({ seen: v.array(v.string()), skipped: v.boolean() });

/**
 * The Pinewood tutorial (B59, ADR 0064), live: game events become marks, the marks give the step, the
 * HUD's coach card shows it. Its progress is a save slice, so a reload mid-tutorial carries on.
 */
export function installTutorial(ctx: FeatureContext): void {
  const { sim, hud } = ctx;
  const seen = new Set<Mark>();
  let skipped = storage()?.getItem(TUTORIAL_KEY) === 'done';
  let loaded = false;
  let start: { x: number; z: number } | null = null;

  persist(sim, {
    key: 'tutorial',
    schema: SLICE,
    save: () => ({ seen: [...seen], skipped }),
    load(data) {
      loaded = true;
      seen.clear();
      for (const m of marksOf(data.seen)) seen.add(m);
      skipped = data.skipped;
    },
  });

  const finish = (why: 'done' | 'skipped') => {
    try {
      storage()?.setItem(TUTORIAL_KEY, 'done');
    } catch {
      /* private mode: it shows again next new game */
    }
    hud.pushFeed(why === 'done' ? T.complete : T.skippedFeed, why === 'done' ? T.completeAccent : '', performance.now() / 1000);
  };

  const mark = (m: Mark) => {
    if (skipped || seen.has(m)) return;
    seen.add(m);
    // Done at dawn: the account remembers now (the dawn report pauses the game before another frame).
    if (stepOf(seen, false) === 'done') {
      skipped = true;
      finish('done');
    }
  };

  sim.events.on('scavenge/looted', () => mark('looted'));
  sim.events.on('craft/done', () => mark('crafted'));
  sim.events.on('base/changed', (e) => {
    if (e.what === 'built') mark('built');
  });
  sim.events.on('time/phase', (e) => {
    if (e.phase === 'dusk' || e.phase === 'night') mark('dusk');
    if (e.phase === 'dawn' && seen.has('dusk')) mark('dawn');
  });

  hud.actions.tutorial = {
    skip() {
      if (skipped) return;
      skipped = true;
      finish('skipped');
    },
    replay() {
      skipped = false;
      seen.clear();
      const at = ctx.cameraFocus();
      start = at && { x: at.x, z: at.z };
      try {
        storage()?.removeItem(TUTORIAL_KEY);
      } catch {
        /* nothing kept */
      }
    },
  };

  ctx.onFrame(() => {
    const clock = getClock(sim);
    // A game saved before the tutorial existed, past its first day: nothing to teach.
    if (!loaded && !skipped && seen.size === 0 && (clock?.day() ?? 1) > 1) skipped = true;
    const at = ctx.cameraFocus();
    if (at && !seen.has('moved')) {
      start ??= { x: at.x, z: at.z }; // a copy: the focus is one object, moved in place
      if (Math.hypot(at.x - start.x, at.z - start.z) >= MOVE_DISTANCE) mark('moved');
    }
    const step = stepOf(seen, skipped);
    hud.set(hud.tutorial, { step, number: stepNumber(step), of: TEACH_STEPS, dark: clock?.phase() === 'night' });
  });

  ctx.debugValue('tutorial.step', () => stepOf(seen, skipped));
}
