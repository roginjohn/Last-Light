import type { FeatureModule } from '../app/featureModule';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import { registerSurvival } from '../sim/survival';
import { EN } from '../ui/strings/en';

const F = EN.needs.feed;
const LEVEL = { ok: 0, warn: 1, stamina: 2, empty: 3 } as const;

/**
 * Survival meters (B16): food and water with graded warnings, health regen when fed and calm,
 * eating and drinking from the quickbar or inventory, and Hard mode's infection (a setting).
 */
export const survival: FeatureModule = {
  id: 'survival',
  description:
    'Survival (B16): food and water drain (faster when active), warn, stop stamina regen, then slowly hurt (never an instant death); health regenerates when fed and calm; eat and drink from the quickbar or inventory; optional infection (Hard).',
  defaultEnabled: true,
  install({ sim, content, hud, settings, onFrame, debugValue }) {
    const player = playerOf(sim),
      inv = getInventory(sim);
    if (!player || !inv) return;
    const sv = registerSurvival(sim, content, player, inv);
    const feed = (text: string) => hud.pushFeed(text, '', performance.now() / 1000);
    const level = { food: 0, water: 0 };
    const MESSAGES = {
      food: { warn: F.foodWarn, stamina: F.foodStamina, empty: F.foodEmpty },
      water: { warn: F.waterWarn, stamina: F.waterStamina, empty: F.waterEmpty },
    };
    sim.events.on('survival/need', ({ need, level: l }) => {
      level[need] = LEVEL[l];
      if (l !== 'ok') feed(MESSAGES[need][l]);
    });
    sim.events.on('survival/used', ({ item }) => feed(F.used(content.items.has(item) ? content.items.get(item).name : item)));
    sim.events.on('survival/infected', () => feed(F.infected));
    sim.events.on('survival/cured', () => feed(F.cured));

    let infection: boolean | null = null;
    onFrame(() => {
      // The Hard-mode setting can change any time: the sim hears it as a command (deterministic replays).
      if (settings.infection !== infection) {
        infection = settings.infection;
        sim.commands.push('survival/rules', { infection });
      }
      hud.set(hud.needs, {
        food: Math.ceil(sv.need('food')),
        foodMax: sv.max('food'),
        water: Math.ceil(sv.need('water')),
        waterMax: sv.max('water'),
        foodLevel: level.food,
        waterLevel: level.water,
        infection: Math.ceil(sv.infection()),
      });
    });
    debugValue('survival.food', () => Math.round(sv.need('food')));
    debugValue('survival.water', () => Math.round(sv.need('water')));
    debugValue('survival.infection', () => Math.round(sv.infection()));
  },
};
