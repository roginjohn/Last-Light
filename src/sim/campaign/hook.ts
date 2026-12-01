import type { Simulation } from '../simulation';

/** What the night director and the radio ask of the campaign (B39). It loads after startup. */
export interface CampaignHook {
  /** Tonight (night `n`) is the Final Night. */
  finalTonight(n: number): boolean;
  /** Radio channels the repaired masts have opened (more messages a morning). */
  channels(): number;
  /** The night the rescue comes after (the Final Night), once called; null before. */
  rescueAfter(): number | null;
  /** Masts repaired, and needed for the rescue (Endless: 0). */
  progress(): { repaired: number; needed: number };
}

const hooks = new WeakMap<Simulation, CampaignHook>();
export const campaignOf = (sim: Simulation): CampaignHook | undefined => hooks.get(sim);
export const setCampaign = (sim: Simulation, h: CampaignHook): void => void hooks.set(sim, h);
