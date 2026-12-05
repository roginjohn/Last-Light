/** What the tutorial's coach card shows (B59): a teach step, the wait for dusk, the night (the test), or nothing. */
export type TutorialStep = 'move' | 'search' | 'craft' | 'build' | 'ready' | 'night' | 'done';

/** The coach card: the step, its number among the teach steps (0 for the others), and whether night has fallen. */
export interface TutorialView {
  step: TutorialStep;
  number: number;
  of: number;
  dark: boolean;
}
