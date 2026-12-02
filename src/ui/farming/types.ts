/**
 * The garden bed card (B28, mockup 27) while Rook stands at a bed: the crop and how it's doing, its
 * water, what it will give, and (on an empty bed) the seeds he can plant, the chosen one marked.
 */
export interface GardenView {
  title: string;
  /** The state line (Growing · day 2 of 4, Ready to harvest, Dry: water it, Empty). */
  status: string;
  /** Something needs doing (dry, or ready). */
  alert: boolean;
  /** 0..1, or −1 with no crop. */
  growth: number;
  /** 0..1. */
  water: number;
  /** Expected harvest ("~12 potatoes · 6 seeds"), or "". */
  yield: string;
  /** Soil stars ("Soil ★★☆", B42), and what the weather can do here ("Outside: crows by day…"). */
  soil: string;
  risk: string;
  /** The seed picker (an empty bed only): every seed on hand. */
  seeds: readonly { id: string; name: string; count: number; selected: boolean }[] | null;
}
