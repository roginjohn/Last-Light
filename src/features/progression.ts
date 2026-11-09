import type { FeatureModule } from '../app/featureModule';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerProgression } from '../sim/progression';
import { EN } from '../ui/strings/en';
import { levelView } from './views/shared';
import type * as ProgressViews from './views/progressView';

const R = EN.progress;

/**
 * Progression (B20, GAME_PLAN §10, mockup 11): XP and levels (the level badge on the vitals), skill
 * points for perks in four trees (the inventory's Skills tab), blueprints learned on pickup, and the
 * dawn report, which pauses the game until the day is started.
 */
export const progression: FeatureModule = {
  id: 'progression',
  description:
    'Progression (B20): XP from kills, nights, crafting and blueprints; levels and skill points; 16 perks in four trees (Skills tab); blueprints; zombie drops; the dawn report.',
  defaultEnabled: true,
  install({ sim, content, hud, onFrame, debugValue }) {
    const player = playerOf(sim),
      inv = getInventory(sim);
    if (!player || !inv) return;
    const p = registerProgression(sim, content, player, inv);
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    sim.events.on('progress/level', (e) => feed(R.feed.level(e.level)));
    sim.events.on('progress/perk', (e) => feed(R.feed.perk(content.skills.get(e.perk).name)));
    sim.events.on('progress/blueprint', (e) => feed(R.feed.blueprint(content.recipes.get(e.recipe).name)));
    let views: typeof ProgressViews | null = null;
    const loading = import('./views/progressView').then((m) => (views = m));
    sim.events.on('progress/dawn', (r) => void loading.then((m) => (hud.dawn.value = m.dawnView(content, sim, p, r))));
    hud.actions.progress = {
      perk: (id) => p.take(id),
      startDay: () => (hud.dawn.value = null),
    };

    let seen = -1,
      skills = -1;
    onFrame(() => {
      if (p.version() !== seen) {
        seen = p.version();
        hud.set(hud.level, levelView(p));
      }
      const menu = hud.menu.peek();
      if ((menu === 'inventory' || menu === 'dawn' || menu === 'settings') && skills !== seen && views) {
        skills = seen;
        hud.skills.value = views.skillsView(content, p);
      }
    });
    debugValue('progress.level', () => p.level());
    debugValue('progress.xp', () => `${p.xp()}/${p.need()}`);
    debugValue('progress.points', () => p.points());
    debugValue('progress.perks', () => content.skills.all.filter((k) => p.has(k.id)).length);
  },
};
