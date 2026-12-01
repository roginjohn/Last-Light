import type { FeatureModule } from '../app/featureModule';

/**
 * The campaign (B39, GAME_PLAN §3): repair the relay masts (each opens a radio channel and raises the
 * rescue signal), then the Final Night, then the rescue lands at home. Endless has no rescue; Custom
 * changes its knobs (New game). The sim, the beacons, the prompts and the ending load after startup.
 */
export const campaign: FeatureModule = {
  id: 'campaign',
  description:
    'The campaign (B39): repair the relay masts (signal %, radio channels), the Final Night, the rescue at home; Endless and Custom runs; permadeath; the ending screen.',
  defaultEnabled: true,
  install(ctx) {
    void import('./campaignLive').then((m) => m.installCampaign(ctx));
  },
};
