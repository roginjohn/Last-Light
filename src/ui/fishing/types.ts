/**
 * The fishing panel (B27, mockup 28) while Rook has a line out: waiting, a bite, the tension bar
 * while reeling (0..1, with the sweet spot), and the last catch for a moment after.
 */
export interface FishingView {
  phase: 'wait' | 'bite' | 'fight' | 'caught' | 'lost';
  tension: number;
  lo: number;
  hi: number;
  progress: number;
  /** Quick-fish: no tension bar, just hold. */
  quick: boolean;
  /** The headline (Bite!, Perch · 0.4 kg, The line snapped…). */
  title: string;
  /** The line under it (what to press, what was caught). */
  detail: string;
}

/** The fish log (B27) on the pause menu's Character page: one row per species or junk caught. */
export interface FishLogView {
  /** Every kind there is (B43): found ones with their count and best; the rest as "???" with where and when to look. */
  rows: readonly { id: string; name: string; count: number; best: string; rare: boolean; found: boolean; hint: string }[];
  /** Lore read from bottles (B43). */
  lore: readonly { title: string; text: string }[];
  /** Kinds caught of all there are (e.g. 3 of 6). */
  found: number;
  total: number;
}
