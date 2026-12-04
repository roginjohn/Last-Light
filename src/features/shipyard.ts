import type { FeatureModule } from '../app/featureModule';

/**
 * The shipyard (B49, GAME_PLAN §13–14): a claimed place at Gull Bay with a trawler's hulk on the
 * slipway, restored a stage a day (paid for, started at the hulk, done at dawn) and launched there.
 */
export const shipyard: FeatureModule = {
  id: 'shipyard',
  description: 'The shipyard (B49): the trawler’s hulk on the Gull Bay slipway, restored in three stages, one a day, then launched.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, the hulk's model and the text) loads after startup.
    if (ctx.content.balance.shipyard) void import('./shipyardLive').then((m) => m.installShipyard(ctx));
  },
};
