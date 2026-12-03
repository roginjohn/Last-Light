import type { Content } from '../../content';

type Rules = NonNullable<Content['balance']['hazards']>['warmth'];

/** What's true of Rook this step for his warmth (B44). */
export interface Exposure {
  home: boolean;
  /** Dusk or night. */
  night: boolean;
  /** The day phase of a hot day. */
  hotDay: boolean;
  wet: boolean;
  swimming: boolean;
  jacket: boolean;
}

/**
 * Warmth, one step (pure; −1 freezing … 1 heatstroke, 0 comfortable): nights away from home cool it
 * (×`wet` in wet weather), swimming cools it, a hot day away from home warms it; the field jacket cuts
 * the cold. With nothing pulling it, it eases back to 0, quickly at home.
 */
export function warmthStep(w: number, r: Rules, x: Exposure, dt: number): number {
  const cut = x.jacket ? r.jacketCut : 1;
  let rate = 0;
  if (!x.home && x.night) rate -= r.night * (x.wet ? r.wet : 1) * cut;
  if (x.swimming) rate -= r.swim * cut;
  if (!x.home && x.hotDay) rate += r.heat;
  if (rate !== 0) return Math.max(-1, Math.min(1, w + rate * dt));
  const back = (x.home ? r.recover : r.recover * 0.3) * dt;
  return Math.abs(w) <= back ? 0 : w - Math.sign(w) * back;
}
