/**
 * The wave card (B19, mockup 14): tonight's forecast at dusk, the next wave during a gap (with the
 * bell). Built by the game from the night director; the UI never imports the sim.
 */
export interface WaveCardView {
  kind: 'tonight' | 'next';
  night: number;
  big: boolean;
  /** The campaign's Final Night (B39). */
  final?: boolean;
  /** Whole seconds until it comes (the gap), or until nightfall (the forecast). */
  seconds: number;
  rows: readonly { zombie: string; name: string; count: number; note: string }[];
  total: number;
  /** Waves tonight (forecast). */
  waves: number;
  /** The bell can be rung now (a gap with a wave to come). */
  bell: boolean;
  /** XP bonus for ringing it, percent. */
  bellBonus: number;
}
