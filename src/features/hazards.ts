import type { FeatureModule } from '../app/featureModule';

/**
 * Weather hazards (B44, GAME_PLAN §5, §7, §16, mockup 20): lightning in storms (a lightning rod
 * takes the strike; else a floodlight goes out or wood catches fire), fire that spreads between
 * wooden pieces (never in the wet; E with water puts it out), cold nights and hot days, toxic zones
 * (a gas mask with filters), and the rain tank.
 */
export const hazards: FeatureModule = {
  id: 'hazards',
  description:
    'Hazards (B44): lightning in storms (lightning rods), spreading fire put out with water, warmth (cold nights away from home, wet, swimming; heat by day; the field jacket), toxic zones with gas masks and filters, and the rain tank filling the stash in wet weather.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, models, prompts and text) loads after startup.
    void import('./hazardsLive').then((m) => m.installHazards(ctx));
  },
};
