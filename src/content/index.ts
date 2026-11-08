import { buildContent, formatIssues, type Content } from './validate';

/**
 * The game's content, loaded from every JSON file under `src/content/` at build time and validated
 * when the game starts. CI runs the same validation (`npm run content`), so a bad file never ships.
 * To add an item, zombie or loot table, edit or add a JSON file: no code changes.
 */
const modules = import.meta.glob<unknown>('./*/*.json', { eager: true, import: 'default' });
const files = Object.fromEntries(Object.entries(modules).map(([path, data]) => [path.slice(2), data]));
const result = buildContent(files);
if (!result.content) throw new Error(`Invalid game content:\n${formatIssues(result.issues)}`);

export const CONTENT: Content = result.content;
export type { Content } from './validate';
export type { Balance, Zombie } from './schemas';
