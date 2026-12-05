import type { SoundId } from '../audio/catalog';
import type { Settings } from '../core/settings';
import { EN_CAPTIONS } from '../ui/strings/enCaptions';
import type { Caption, HudStore } from '../ui/store';

/** Seconds a caption stays up; how many show at once; quieter than this isn't captioned; pan past this gets an arrow. */
const HOLD = 3;
const MAX = 3;
const QUIET = 0.02;
const SIDE = 0.3;

type At = { x: number; z: number };
type Locate = (id: SoundId, at?: At) => { gain: number; pan: number } | null;

/**
 * Subtitles for sound cues (B56, ADR 0061, GAME_PLAN §18): when Subtitles is on, a sound worth
 * knowing about (a groan, a wall breaking, the bell, Scout's bark) shows as a line of text at the
 * bottom of the screen, with an arrow when it comes from the left or right. Sounds too far away to
 * hear aren't captioned. The same line again refreshes instead of stacking. Captions work with the
 * sound muted, so they never depend on the audio playing.
 */
export function createCaptions(hud: HudStore, settings: Readonly<Settings>, locate: Locate) {
  let now = 0;
  let next = 1;
  return {
    /** Captions a sound (by `key`, or the sound's own id) played at `at`. */
    say(id: SoundId, at: At | undefined, key: string = id): void {
      const text = EN_CAPTIONS[key];
      if (!settings.subtitles || !text) return;
      const spot = locate(id, at);
      if (spot && spot.gain < QUIET) return;
      const side: Caption['side'] = !spot ? 0 : spot.pan < -SIDE ? -1 : spot.pan > SIDE ? 1 : 0;
      const rest = hud.captions.peek().filter((c) => c.text !== text);
      hud.captions.value = [...rest, { id: next++, text, side, until: now + HOLD }].slice(-MAX);
    },
    /** Game time passes (captions wait while the game is paused); old ones go. */
    tick(dt: number): void {
      now += dt;
      const list = hud.captions.peek();
      if (list.length === 0) return;
      const keep = settings.subtitles ? list.filter((c) => c.until > now) : [];
      if (keep.length !== list.length) hud.captions.value = keep;
    },
  };
}
