import data from 'virtual:content';
import { assembleContent, type Content } from './assemble';
import { Registry } from './registry';

/**
 * The game's content: every JSON file under `src/content/`, validated when the game is bundled
 * (`tools/build/contentPlugin.ts`; a bad file fails the build, the dev server and the tests) and
 * shipped with its defaults filled in, so the schemas never load in the browser. CI runs the same
 * validation (`npm run content`). To add an item, zombie or loot table, edit or add a JSON file.
 */
export const CONTENT: Content = assembleContent(data);

/**
 * Adds the maps to the content (B31), and the balance sections only after-startup features read
 * (B43: vehicles, fishing, farming, the trader, survivors, outposts, the campaign). They load beside
 * the startup bundle: boot awaits this before building the world, and the tests load them up front.
 */
export async function loadMaps(): Promise<void> {
  if (CONTENT.maps.size > 0) return;
  const [{ default: maps }, { default: late }] = await Promise.all([import('virtual:content-maps'), import('virtual:content-late')]);
  Object.assign(CONTENT.balance, late);
  CONTENT.maps = new Registry('maps', maps);
}
export type { Content } from './assemble';
export type { Balance, Zombie } from './schemas';
