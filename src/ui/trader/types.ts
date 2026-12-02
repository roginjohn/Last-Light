/** One offer on the trade screen (B41, mockup 19): what Rook gives, what he gets, and whether he can. */
export interface TradeRow {
  id: string;
  give: { item: string; category: string; count: number; name: string };
  get: { item: string; category: string; count: number; name: string };
  rare: boolean;
  /** "Trade", or why not: "Trust 3", "Sold", "Need 20". */
  button: string;
  enabled: boolean;
}

/** The Trader tab (B41): Mack's cart while Rook is at it. */
export interface TraderView {
  /** "Trader · Route 9 outpost" */
  heading: string;
  name: string;
  /** Trust 1–5, and its line ("Trust 2/5: better offers as trust grows"). */
  trust: number;
  trustLine: string;
  /** "Leaves at first light · stock changes each visit" */
  leaves: string;
  rows: TradeRow[];
}

/** The trade button (B41). */
export interface TraderActions {
  trade(offer: string): void;
}
