/**
 * The field guide (B45, mockup 10) on the pause menu's Character page: every zombie type, threat
 * dots, what it does and its counter once met, "Not met yet" until then. Text comes ready-made from
 * the roster chunk.
 */
export interface FieldGuideView {
  title: string;
  /** e.g. "4 of 9 met". */
  summary: string;
  counterLabel: string;
  rows: readonly {
    id: string;
    name: string;
    met: boolean;
    /** 1–3 (●○○ … ●●●). */
    threat: number;
    threatLabel: string;
    role: string;
    counter: string;
  }[];
}
