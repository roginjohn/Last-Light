/**
 * What the tutorial's coach card shows (B65, Tutorial 2.0): a teach step of Day 1, 2 or 3, the wait
 * for dusk (`prep`), the first night (the test), a free afternoon on Day 2 (`free`), or nothing.
 */
export type TutorialStep =
  'move' | 'search' | 'equip' | 'fight' | 'eat' | 'craft' | 'gate' | 'prep' | 'night' | 'scout' | 'water' | 'free' | 'mast' | 'done';

/**
 * The coach card: the step, the tutorial's day (1–3), the step's number among that day's teach steps
 * (0 for the others), how many parts of a step with several are done (eat and drink, three commands),
 * whether night has fallen, and whether Scout has been found (his step reads differently before).
 */
export interface TutorialView {
  step: TutorialStep;
  day: number;
  number: number;
  of: number;
  parts: number;
  partsOf: number;
  dark: boolean;
  found: boolean;
}

/** The objective line under the clock (B65): what to do next, and how far along ("2 of 7"). */
export interface ObjectiveView {
  text: string;
  progress: string;
}

/** A field note (B65): a hint shown once, kept in the Journal. */
export interface FieldNote {
  id: string;
  title: string;
  text: string;
  day: number;
}
