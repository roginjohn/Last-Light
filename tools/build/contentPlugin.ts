import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { formatIssues, parseContent } from '../../src/content/validate';

const ID = 'virtual:content';
const RESOLVED = '\0' + ID;
const TEXT_ID = 'virtual:content-text';
const TEXT_RESOLVED = '\0' + TEXT_ID;
const MAPS_ID = 'virtual:content-maps';
const MAPS_RESOLVED = '\0' + MAPS_ID;
/** Kinds whose descriptions only menus show: served apart (ADR 0028), so they load with those menus. */
const TEXT_KINDS = ['items', 'structures', 'tech'] as const;

/**
 * Validates `src/content/<folder>/<name>.json` when the game is bundled and serves the result as
 * `virtual:content`: plain JSON with schema defaults filled in. Invalid content fails the build,
 * the dev server and the tests with every issue listed. Item, structure and tech descriptions are
 * taken out and served as `virtual:content-text` (read through `src/content/text.ts`), which only the
 * menus that show them import: they stay out of the startup bundle. Maps (B31: the biggest content)
 * are served apart too, as `virtual:content-maps`, which boot loads beside the startup bundle.
 */
export function contentPlugin(root = join(process.cwd(), 'src/content')): Plugin {
  return {
    name: 'last-light-content',
    resolveId: (id) => ({ [ID]: RESOLVED, [TEXT_ID]: TEXT_RESOLVED, [MAPS_ID]: MAPS_RESOLVED })[id],
    load(id) {
      if (id !== RESOLVED && id !== TEXT_RESOLVED && id !== MAPS_RESOLVED) return undefined;
      const files: Record<string, unknown> = {};
      for (const folder of readdirSync(root, { withFileTypes: true })) {
        if (!folder.isDirectory()) continue;
        for (const name of readdirSync(join(root, folder.name))) {
          if (!name.endsWith('.json')) continue;
          const path = join(root, folder.name, name);
          this.addWatchFile(path);
          files[relative(root, path).split('\\').join('/')] = JSON.parse(readFileSync(path, 'utf8'));
        }
      }
      const { content, issues } = parseContent(files);
      if (!content) throw new Error(`Invalid game content:\n${formatIssues(issues)}`);
      const text: Record<string, Record<string, string>> = {};
      for (const kind of TEXT_KINDS) {
        text[kind] = {};
        for (const entry of content.entries[kind] as { id: string; description: string }[]) {
          text[kind][entry.id] = entry.description;
          entry.description = '';
        }
      }
      const maps = content.entries.maps;
      content.entries.maps = [];
      const out = id === RESOLVED ? content : id === TEXT_RESOLVED ? text : maps;
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(out))});`;
    },
  };
}
