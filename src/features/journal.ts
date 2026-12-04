import type { FeatureModule } from '../app/featureModule';
import { loadJournal } from '../content';

/**
 * The journal and challenges (B53, GAME_PLAN §16, mockup 22): notes, tapes and photos found in
 * containers, sets that give XP and decor, clues to hidden stashes, Rook's logbook, survivors'
 * stories, and the account's daily and weekly challenges with their cosmetics.
 */
export const journal: FeatureModule = {
  id: 'journal',
  description:
    'Journal and challenges (B53): entries found while searching, set rewards, stash clues, the logbook, daily and weekly challenges and cosmetics. Off in the `?spawns=` sandbox.',
  defaultEnabled: true,
  install(ctx) {
    // All of it, its content too, loads after startup; not in the sandbox (no clock, no base).
    if (!ctx.time) return;
    void loadJournal()
      .then(() => (ctx.content.balance.journal ? import('./journalLive') : null))
      .then((m) => m?.installJournal(ctx));
  },
};
