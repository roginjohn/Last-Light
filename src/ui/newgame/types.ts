import type { Difficulty } from '../../core/difficulty';

/** A new game's run (B39), as the setup screen builds it (the sim's RunSettings has the same shape). */
export interface RunChoice {
  mode: 'campaign' | 'endless' | 'custom';
  day: number;
  horde: number;
  loot: number;
  permadeath: boolean;
  masts: number;
  /** Campaign and Endless (B57): the preset that set horde and loot. */
  difficulty?: Difficulty | undefined;
}

/** The run's end (B39): rescued after the Final Night, or a permadeath run lost. */
export interface EndingView {
  won: boolean;
  /** Nights survived. */
  nights: number;
  masts: number;
  endless: boolean;
}

/** A map New game can start on, or the Save page can switch to (B52). */
export interface MapChoice {
  id: string;
  name: string;
  blurb: string;
  /** Its save's day, or null when it has none. */
  day: number | null;
  /** The map in play. */
  current: boolean;
}
