/** What the banner shows; the night feature fills it from the sim each frame. */
export interface NightStatus {
  phase: 'dusk' | 'wave' | 'gap' | 'dawn';
  wave: number;
  waves: number;
  timeLeft: number;
  alive: number;
  wallsStanding: number;
  wallsTotal: number;
  /** A damaged wall is within reach: show the repair hint. */
  canRepair: boolean;
  repairing: boolean;
  backpack: boolean;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The banner's headline and detail lines for a status (pure, so it's unit-tested). */
export function nightText(s: NightStatus): { title: string; detail: string; hint: string } {
  const title =
    s.phase === 'dusk'
      ? `Dusk — they come in ${clock(s.timeLeft)}`
      : s.phase === 'wave'
        ? `Wave ${s.wave + 1} of ${s.waves}`
        : s.phase === 'gap'
          ? `Wave ${s.wave + 1} survived — next in ${clock(s.timeLeft)}`
          : 'Dawn — you made it through the night';
  const walls = `Walls ${s.wallsStanding}/${s.wallsTotal}`;
  const detail = s.phase === 'wave' ? `${s.alive} left · ${walls}` : walls;
  const hint = s.repairing ? 'Repairing…' : s.canRepair ? 'Hold E to repair' : s.backpack ? 'Your backpack is where you fell' : '';
  return { title, detail, hint };
}
