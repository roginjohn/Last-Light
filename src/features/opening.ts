import type { FeatureModule } from '../app/featureModule';

/**
 * The opening (B65, ADR 0070): the title screen over a live dusk diorama, and for a new Pinewood game
 * the 45-second intro. It isn't installed like the other modules: boot starts it once the save has
 * loaded (it needs to know whether there's a game to continue), and only when this flag is on. Off
 * on test pages (`?seed=`, `?debug=`); `?flags=opening` turns it back on.
 */
export const opening: FeatureModule = {
  id: 'opening',
  description: 'The opening (B65): the title screen (Continue, New game, Settings, Credits) and the intro for a new Pinewood game.',
  defaultEnabled: true,
  install() {
    /* boot starts it: see main.ts */
  },
};
