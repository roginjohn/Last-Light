import type { FeatureModule } from '../app/featureModule';

/**
 * The wandering trader (B41, GAME_PLAN §16): Mack's cart comes to one of Rook's outposts (home,
 * before there's one) every few days, announced on the radio, and stays until first light. Barter
 * only; trust 1–5 opens better offers. The sim, the cart, the prompt and the Trader tab load after startup.
 */
export const trader: FeatureModule = {
  id: 'trader',
  description: 'The wandering trader (B41): Mack visits an outpost every few days; barter offers, trust 1–5, the radio announces him.',
  defaultEnabled: true,
  install(ctx) {
    void import('./traderLive').then((m) => m.installTrader(ctx));
  },
};
