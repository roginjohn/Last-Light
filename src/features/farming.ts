import type { FeatureModule } from '../app/featureModule';

/**
 * Farming (B28, GAME_PLAN §11, mockup 27): garden beds (build mode's Food & water tab) grow lettuce,
 * potatoes, corn and pumpkins over in-game days while watered. E at a bed plants, waters (with a full
 * watering can) or harvests; at the lake or river it fills the can. Rain waters every bed. The bed
 * card shows the crop, growth, water and harvest, and the seeds to choose from on an empty bed.
 */
export const farming: FeatureModule = {
  id: 'farming',
  description:
    'Farming (B28): garden beds (6 plants) for lettuce, potatoes, corn and pumpkins; plant, water (a watering can filled at the lake or river) and harvest with E; growth over in-game days while watered; rain waters every bed; seeds from the stash, scavenging, supply drops and harvests; zombies trample crops; the bed card.',
  defaultEnabled: true,
  install(ctx) {
    // B39: the whole feature (its sim, models, prompts and text) loads after startup.
    void import('./farmingLive').then((m) => m.installFarming(ctx));
  },
};
