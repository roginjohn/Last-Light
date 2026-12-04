/** One entry on a journal page (B53): found, or a gap still to find. */
interface EntryView {
  id: string;
  title: string;
  /** Its words, or empty while not found. */
  text: string;
  by: string;
  /** "Day 3", or empty while not found. */
  day: string;
  found: boolean;
  /** A clue's line ("Clue added to the map: …"), when this entry is one and was found. */
  clue: string;
}

/** A row in the journal's list and the page it opens. */
export interface JournalRow {
  id: string;
  name: string;
  /** "3 / 5", "auto", "2" or "?". */
  count: string;
  locked: boolean;
  done: boolean;
  /** The page: entries (newest found first for the logbook), and a line under them. */
  entries: EntryView[];
  note: string;
}

export interface JournalGroup {
  heading: string;
  rows: JournalRow[];
}

/** One challenge's card (B53). */
export interface ChallengeCard {
  id: string;
  text: string;
  track: string;
  progress: number;
  target: number;
  done: boolean;
  reward: string;
}

/** A cosmetic in the Rewards list. */
export interface LookCard {
  id: string;
  name: string;
  slot: 'rook' | 'scout' | 'paint';
  shape: string;
  color: string;
  owned: boolean;
  worn: boolean;
}

/** The Journal tab (B53, mockup 22): the sets and Rook's own pages, and the account's challenges. */
export interface JournalView {
  title: string;
  groups: JournalGroup[];
  challenges: { resets: string; weekResets: string; daily: ChallengeCard[]; weekly: ChallengeCard[]; looks: LookCard[] };
}

export interface JournalActions {
  /** Wears a cosmetic (or takes the slot's off with null). */
  wear(slot: 'rook' | 'scout', id: string | null): void;
}
