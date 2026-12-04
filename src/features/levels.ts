import type { FeatureModule } from '../app/featureModule';

/**
 * Base levels (B51, GAME_PLAN §8.3): the safehouse in the yard, raised a level at its door (needs,
 * then a cost) from a cabin to a two-storey haven with a radio mast; each level widens the build
 * area, raises the wall cap and lets in new pieces (the med station, the bunkhouse, watchtowers, decor).
 */
export const levels: FeatureModule = {
  id: 'levels',
  description: 'Base levels (B51): the safehouse grows from a cabin to a haven; each level widens the build area and raises the wall cap.',
  defaultEnabled: true,
  install(ctx) {
    // The whole feature (its sim, the safehouse and the pieces' models, the text) loads after startup.
    if (ctx.content.balance.levels) void import('./levelsLive').then((m) => m.installLevels(ctx));
  },
};
