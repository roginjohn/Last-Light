import type { FeatureModule } from '../app/featureModule';

/**
 * Rekindle the Grid (B46, GAME_PLAN §15.1, mockup 29): repair Pinewood's substations and the lines
 * between them; lit zones get streetlights (zombies under them are seen and slowed), a gas pump,
 * freezers and chargers, electric fences on claimed outposts, a charging flashlight, and power for
 * home. They hum and glow and draw zombies. Storms and Brutes knock it out (the radio says where).
 */
export const grid: FeatureModule = {
  id: 'grid',
  description:
    'Rekindle the Grid (B46): substations and lines as a graph, repairs with parts, powered zones (streetlights, pump fuel, freezers, chargers, fences, flashlight charging, power for home), outages on the radio, lit corridors at night and the night map.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, models, map overlay and text) loads after startup.
    void import('./gridLive').then((m) => m.installGrid(ctx));
  },
};
