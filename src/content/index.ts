import data from 'virtual:content';
import { assembleContent, type Content } from './assemble';

/**
 * The game's content: every JSON file under `src/content/`, validated when the game is bundled
 * (`tools/build/contentPlugin.ts`; a bad file fails the build, the dev server and the tests) and
 * shipped with its defaults filled in, so the schemas never load in the browser. CI runs the same
 * validation (`npm run content`). To add an item, zombie or loot table, edit or add a JSON file.
 */
export const CONTENT: Content = assembleContent(data);
export type { Content } from './assemble';
export type { Balance, Zombie } from './schemas';
