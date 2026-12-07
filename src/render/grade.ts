/**
 * Colour grading by time of day and weather (B66). Grading works on every tier, including Low, which
 * has no post-processing: it tints the sun (moon) and sky light, sets the exposure and the strength of
 * the rim light, so the picture is graded where it is lit rather than in an extra full-screen pass.
 * Picture only: nothing here reaches the simulation, so the stealth light field never changes.
 */

/** The weather kinds the radio rolls (B25, B44); anything else grades as clear. */
export type GradeWeather = 'clear' | 'fog' | 'heat' | 'rain' | 'storm';

export const isGradeWeather = (v: string | null | undefined): v is GradeWeather =>
  v === 'clear' || v === 'fog' || v === 'heat' || v === 'rain' || v === 'storm';

export interface Grade {
  /** Multiplies the renderer's base exposure. */
  exposure: number;
  /** Linear RGB multipliers for the key (sun/moon) light. */
  key: [number, number, number];
  /** Linear RGB multipliers for the sky (hemisphere) light. */
  fill: [number, number, number];
  /** Rim light strength, 0..1 (outlines Rook, zombies and fences against the ground). */
  rim: number;
}

export const newGrade = (): Grade => ({ exposure: 1, key: [1, 1, 1], fill: [1, 1, 1], rim: 0 });

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How much of night it is at a clock hour, 0 (day) .. 1 (full night). Follows the light keys
 * (lighting.ts DAY_KEYS): night from 20:12 to 04:42, easing through dusk and before dawn.
 */
export function nightness(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 12) return smooth(18.6, 20.2, h);
  return 1 - smooth(4.7, 5.8, h);
}

/** How much of dawn it is, 0..1: the hour around sunrise when mist lies on the ground. */
export function dawnness(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return smooth(4.3, 5.4, h) * (1 - smooth(6.6, 7.8, h));
}

/** Per-weather multipliers: rain cools and darkens, fog flattens, heat warms. Clear is neutral. */
const WEATHER: Readonly<Record<GradeWeather, { exposure: number; key: [number, number, number]; fill: [number, number, number] }>> = {
  clear: { exposure: 1, key: [1, 1, 1], fill: [1, 1, 1] },
  heat: { exposure: 1.02, key: [1.06, 1.0, 0.9], fill: [1.04, 1.0, 0.94] },
  fog: { exposure: 1.03, key: [0.92, 0.95, 0.98], fill: [1.04, 1.05, 1.06] },
  rain: { exposure: 0.95, key: [0.86, 0.92, 1.0], fill: [0.9, 0.95, 1.02] },
  storm: { exposure: 0.92, key: [0.8, 0.88, 1.0], fill: [0.86, 0.92, 1.02] },
};

/** The night grade: a cool moon key, slightly darker blue fill (keeps the dark), a strong rim. */
const NIGHT = { exposure: 1, key: [0.92, 1.02, 1.18] as const, fill: [0.86, 0.94, 1.08] as const, rim: 1 };
/** Dawn: a cool lift with a touch of rose in the key. */
const DAWN = { exposure: 1.04, key: [1.04, 0.98, 1.02] as const, fill: [0.98, 1.0, 1.06] as const };

/**
 * The grade at a clock hour in a weather, written into `out` (no allocation). Daytime in clear
 * weather is exactly neutral, so the day look (and its goldens) is unchanged.
 */
export function gradeAt(hour: number, weather: GradeWeather, out: Grade): Grade {
  const n = nightness(hour),
    d = dawnness(hour) * (1 - n);
  const w = WEATHER[weather];
  out.exposure = w.exposure * (1 + (NIGHT.exposure - 1) * n + (DAWN.exposure - 1) * d);
  const mix = (base: number, night: number, dawn: number): number => base * (1 + (night - 1) * n + (dawn - 1) * d);
  out.key[0] = mix(w.key[0], NIGHT.key[0], DAWN.key[0]);
  out.key[1] = mix(w.key[1], NIGHT.key[1], DAWN.key[1]);
  out.key[2] = mix(w.key[2], NIGHT.key[2], DAWN.key[2]);
  out.fill[0] = mix(w.fill[0], NIGHT.fill[0], DAWN.fill[0]);
  out.fill[1] = mix(w.fill[1], NIGHT.fill[1], DAWN.fill[1]);
  out.fill[2] = mix(w.fill[2], NIGHT.fill[2], DAWN.fill[2]);
  // Rain at night: wet surfaces catch the moon, so the rim stays; fog swallows it a little.
  out.rim = NIGHT.rim * n * (weather === 'fog' ? 0.75 : 1);
  return out;
}
