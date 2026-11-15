import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { formatIssues, parseContent } from '../../src/content/validate';

const ID = 'virtual:content';
const RESOLVED = '\0' + ID;

/**
 * Validates `src/content/<folder>/<name>.json` when the game is bundled and serves the result as
 * `virtual:content`: plain JSON with schema defaults filled in. Invalid content fails the build,
 * the dev server and the tests with every issue listed.
 */
export function contentPlugin(root = join(process.cwd(), 'src/content')): Plugin {
  return {
    name: 'last-light-content',
    resolveId: (id) => (id === ID ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined;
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
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(content))});`;
    },
  };
}
