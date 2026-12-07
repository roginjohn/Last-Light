/** What the opening (B65) shows over the world: the title menu, or the intro's captions and cards. */
export interface OpeningView {
  mode: 'title' | 'intro';
  /** Title: the day Continue picks up on, or null with no game to continue. */
  day: number | null;
  /** Title: New game asks how to play first (a save exists to start over from). */
  setup: boolean;
  /** Intro: the beat on screen (1–6). */
  beat: number;
  /** Intro: who speaks (the radio), or null for a scene caption. */
  speaker: string | null;
  /** Intro: the caption on screen, or null. */
  caption: string | null;
  /** Intro: how black the picture is (0 clear … 1 black). */
  black: number;
  /** Intro: the first objective card is up. */
  card: boolean;
  /** Motion reduced: the beats are still panels. */
  still: boolean;
}
