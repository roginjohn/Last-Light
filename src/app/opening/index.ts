import { getClock } from '../../sim/time';
import { EN_OPENING as O } from '../../ui/strings/enOpening';
import type { OpeningView } from '../../ui/opening/types';
import type { Game } from '../game';
import { createIntro, type Intro } from './intro';

export interface OpeningOptions {
  /** A saved game was continued: the title offers Continue · Day N, and New game asks how to play. */
  continued: boolean;
  /** This game was just started from New game: straight into the intro, no title. */
  fresh: boolean;
  /** The map has the intro (Pinewood); elsewhere New game starts at once. */
  intro: boolean;
}

/** The title's dusk: the cabin's lit, the sky going. */
const TITLE_HOUR = 19.2;
/** The title's slow orbit around the cabin (radians a second). */
const ORBIT = 0.035;
/** The press that started the intro doesn't skip it (s). */
const GRACE = 0.4;
/** Pad buttons that skip the intro (Esc and Start skip through the pause key). */
const PAD_SKIP = ['interact', 'attack', 'dodge', 'inventory', 'map'] as const;

/**
 * The opening (B65), loaded on its own before the first frame: the title over a live dusk scene of
 * the cabin (Continue · Day N, New game, Settings, Credits), and the 45-second intro when a new game
 * starts. Each takes the camera through the game's director hook and pauses the world with a cover
 * screen, under the content warning on first launch. Leaving puts back the game's camera and light.
 */
export function startOpening(game: Game, o: OpeningOptions): void {
  const hud = game.ui.hud;
  const stage = game.stage();
  const rig = stage.view.rig;
  const camera = { pitch: rig.settings.pitch, yaw: rig.settings.yaw, distance: rig.distance };
  const still = (): boolean => game.ui.reducedMotion.peek();
  const mast = game.world.map.def.landmarks.find((l) => l.kind === 'mast') ?? null;
  let uncover: (() => void) | null = null;
  let intro: Intro | null = null;
  let skipping = false;
  let last = '';

  const show = (v: OpeningView): void => {
    const key = JSON.stringify(v);
    if (key !== last) hud.opening.value = v;
    last = key;
  };
  const base: OpeningView = {
    mode: 'title',
    day: null,
    setup: false,
    beat: 0,
    speaker: null,
    caption: null,
    black: 0,
    card: false,
    still: still(),
  };

  let shown = 0;
  const ready = (): boolean => hud.menu.peek() === 'intro' && shown >= GRACE;
  const onKey = (e: KeyboardEvent): void => {
    if (ready() && !e.repeat) skipping = true;
  };
  const onPointer = (): void => {
    if (ready()) skipping = true;
  };

  /** Back to the game: its camera on Rook, its light, the world running. */
  const end = (): void => {
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pointerdown', onPointer, true);
    intro?.dispose();
    intro = null;
    game.director = null;
    stage.view.lighting.hold = null;
    stage.restoreLight();
    Object.assign(rig.settings, { pitch: camera.pitch, yaw: camera.yaw });
    rig.distance = camera.distance;
    const r = stage.rook();
    if (r) rig.snapTo(r.x, r.z, r.y + 0.6);
    hud.opening.value = null;
    hud.actions.opening = { go: () => {}, fresh: () => {}, skip: () => {} };
    uncover?.();
    uncover = null;
  };

  const playIntro = (): void => {
    const was = uncover;
    uncover = game.ui.cover('intro'); // over the title, then the title goes from under it
    was?.();
    intro = createIntro(stage, game.world, mast, camera, still);
    const it = intro;
    skipping = false;
    shown = 0;
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    hud.actions.opening = { go: end, fresh: () => {}, skip: () => void (skipping = true) }; // the Skip button and Esc: at once
    game.director = {
      focus: it.focus,
      frame: (dt) => {
        if (hud.menu.peek() !== 'intro') return void it.frame(0); // held under the warning or the settings
        shown += dt;
        if (shown >= GRACE && stage.input.mode === 'gamepad' && PAD_SKIP.some((a) => stage.input.wasPressed(a))) skipping = true;
        const f = skipping ? null : it.frame(dt);
        if (!f) return end();
        show({
          ...base,
          mode: 'intro',
          beat: f.beat,
          speaker: f.caption === 'radio' ? O.radio : null,
          caption: f.caption ? O.beats[f.caption] : null,
          black: Math.round(f.black * 20) / 20,
          card: f.card,
          still: still(),
        });
      },
    };
  };

  const title = (): void => {
    uncover = game.ui.cover('title');
    const r = stage.rook() ?? { x: 0, y: 0, z: 0 };
    const focus = { x: r.x, z: r.z };
    let yaw = camera.yaw + 0.7;
    game.director = {
      focus,
      frame: (dt) => {
        if (!still()) yaw += ORBIT * dt;
        stage.view.lighting.hold = TITLE_HOUR;
        stage.view.lighting.setHour(stage.view.lighting.hour);
        Object.assign(rig.settings, { pitch: 26, yaw });
        rig.distance = 30;
        rig.snapTo(focus.x, focus.z, r.y + 1.2);
      },
    };
    const day = o.continued ? (getClock(game.sim)?.day() ?? 1) : null;
    hud.actions.opening = {
      go: end,
      fresh: () => (o.intro ? playIntro() : end()),
      skip: () => {},
    };
    show({ ...base, day, setup: o.continued });
  };

  if (o.fresh && o.intro) playIntro();
  else if (!o.fresh) title();
}
