/**
 * The music director (B29, GAME_PLAN §18, BUILD_PLAN §5.19), pure. A threat value 0..1 rises fast
 * and falls slowly (so the music doesn't flicker), and decides which night layers play: the bed
 * through the night, drums above 0.3, tension above 0.65, each with hysteresis (off a little lower
 * than on). By day the guitar comes now and then; a chase by day brings the drums in too.
 */

export interface Threat {
  value: number;
  drums: boolean;
  tension: boolean;
}

/** Seconds to close most of the gap: rising, and falling. */
const RISE = 1.5,
  FALL = 8;
const ON = { drums: 0.3, tension: 0.65 },
  OFF = { drums: 0.2, tension: 0.55 };

export const calm = (): Threat => ({ value: 0, drums: false, tension: false });

/** One step of the smoothed threat towards `target` (0..1), and the layers it switches. */
export function stepThreat(t: Threat, target: number, dt: number): Threat {
  const tau = target > t.value ? RISE : FALL;
  const value = t.value + (Math.max(0, Math.min(1, target)) - t.value) * (1 - Math.exp(-dt / tau));
  return {
    value,
    drums: t.drums ? value > OFF.drums : value >= ON.drums,
    tension: t.tension ? value > OFF.tension : value >= ON.tension,
  };
}

export interface ThreatInputs {
  phase: 'day' | 'dusk' | 'night' | 'dawn';
  /** Zombies near Rook that know he's there (chasing). */
  chasers: number;
  /** Rook's health share 0..1. */
  health: number;
  /** A breach or a Brute in the last few seconds. */
  alarm: boolean;
  big: boolean;
}

/** The threat a moment calls for (before smoothing). */
export function threatOf(i: ThreatInputs): number {
  const base = i.phase === 'night' ? (i.big ? 0.3 : 0.15) : 0;
  const chase = Math.min(0.6, i.chasers * 0.12);
  const hurt = (1 - Math.max(0, Math.min(1, i.health))) * 0.35;
  return Math.min(1, base + chase + hurt + (i.alarm ? 0.35 : 0));
}

export interface Layers {
  day: number;
  night: number;
  drums: number;
  tension: number;
}

/** Target volumes (0..1) of the music layers for the phase and threat; `dayTune` is whether the day's guitar is due. */
export function layersFor(phase: ThreatInputs['phase'], t: Threat, dayTune: boolean): Layers {
  const dark = phase === 'night' || phase === 'dusk';
  return {
    day: !dark && dayTune && !t.drums ? 0.8 : 0,
    night: phase === 'night' ? 1 : phase === 'dusk' ? 0.5 : 0,
    drums: t.drums ? 1 : 0,
    tension: dark && t.tension ? 1 : 0,
  };
}
