/** One message card on the radio screen (B25, mockup 19). */
export interface RadioCard {
  kind: 'weather' | 'drop' | 'horde' | 'rescue' | 'distress' | 'trader';
  title: string;
  body: string;
  /** The small line above the right column ("in", "tonight", "today") and its value ("4 h 30 m", "Big Night"). */
  whenLabel: string;
  when: string;
  /** 0 (none shown) to 3. */
  danger: number;
  /** Weather: the days ahead. */
  forecast?: { day: string; name: string; id: string }[];
}

/** The Radio tab (B25): the bench's display and this morning's messages. */
export interface RadioView {
  /** "Radio bench · Day 10 · 07:30" */
  heading: string;
  frequency: string;
  /** 1–4 dots. */
  signal: number;
  cards: RadioCard[];
  /** Shown instead of cards (no messages yet). */
  empty: string | null;
}
