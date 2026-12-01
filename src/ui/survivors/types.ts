/** One survivor's card in the roster (B40, mockup 18). */
export interface SurvivorCard {
  name: string;
  role: string;
  /** What the role does (one line). */
  does: string;
  /** What they're doing now ("repairing a wall"). */
  doing: string;
  fed: boolean;
  bed: boolean;
  /** "Mood: steady" */
  mood: string;
  /** "Injured · 2 dawns", or null. */
  injured: string | null;
  /** Doing half their job (hungry, no bed or hurt). */
  half: boolean;
}

/** The Survivors tab (B40): who lives at the base, and who is waiting at a distress call. */
export interface SurvivorsView {
  title: string;
  cards: SurvivorCard[];
  waiting: { title: string; where: string; body: string } | null;
}
