/** Phases of the day as the HUD shows them (mirrors the sim clock; the UI never imports the sim). */
export type DayPhase = 'day' | 'dusk' | 'night' | 'dawn';

/** The clock card's input: the game writes it when a shown value changes. */
export interface ClockStatus {
  day: number;
  /** "15:40" */
  time: string;
  phase: DayPhase;
  /** Whole seconds left in the phase. */
  phaseLeft: number;
  /** 0..1 through the cycle (from 06:00), for the marker on the bar. */
  cycle: number;
  /** Each phase's share of the cycle, in order day, dusk, night, dawn (a stable array). */
  segments: readonly number[];
}

/** The night's state at the base, if there's a base to defend. */
export interface NightStatus {
  phase: 'waiting' | 'wave' | 'gap' | 'clear' | 'dawn';
  /** Tonight's number (B19) and whether it's a Big Night. */
  night: number;
  big: boolean;
  /** The campaign's Final Night (B39). */
  final?: boolean;
  wave: number;
  waves: number;
  timeLeft: number;
  alive: number;
  wallsStanding: number;
  wallsTotal: number;
  /** A damaged wall is within reach. */
  canRepair: boolean;
  repairing: boolean;
  backpack: boolean;
}

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** "15:40" for a clock hour (0 ≤ h < 24). */
export function formatHour(h: number): string {
  const total = Math.floor(h * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function detailFor(c: ClockStatus | null, n: NightStatus | null): string {
  if (n?.phase === 'wave') return `Wave ${n.wave + 1} of ${n.waves} · ${n.alive} left`;
  if (n?.phase === 'gap') return `Wave ${n.wave + 1} survived · next in ${mmss(n.timeLeft)}`;
  if (!c) return '';
  if (c.phase === 'day') return `Dusk in ${mmss(c.phaseLeft)}`;
  if (c.phase === 'dusk') return `Night falls in ${mmss(c.phaseLeft)}`;
  if (c.phase === 'night') return n?.phase === 'clear' ? `Waves held · dawn in ${mmss(c.phaseLeft)}` : `Dawn in ${mmss(c.phaseLeft)}`;
  return n ? `You made it through the night · morning in ${mmss(c.phaseLeft)}` : `Morning in ${mmss(c.phaseLeft)}`;
}

/** The clock card's lines for a status (pure, so it's unit-tested). */
export function clockText(c: ClockStatus | null, n: NightStatus | null): { title: string; detail: string; hint: string } {
  const atNight = c?.phase === 'night' && n;
  const title = !c ? '' : atNight ? `Night ${n.night} · ${c.time}` : `Day ${c.day} · ${c.time}`;
  const walls = n ? ` · Walls ${n.wallsStanding}/${n.wallsTotal}` : '';
  const hint = n?.backpack ? 'Your backpack is where you fell' : '';
  return { title, detail: detailFor(c, n) + walls, hint };
}
