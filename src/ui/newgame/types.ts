/** A new game's run (B39), as the setup screen builds it (the sim's RunSettings has the same shape). */
export interface RunChoice {
  mode: 'campaign' | 'endless' | 'custom';
  day: number;
  horde: number;
  loot: number;
  permadeath: boolean;
  masts: number;
}

/** The run's end (B39): rescued after the Final Night, or a permadeath run lost. */
export interface EndingView {
  won: boolean;
  /** Nights survived. */
  nights: number;
  masts: number;
  endless: boolean;
}
