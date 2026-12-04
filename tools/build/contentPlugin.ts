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
const LATE_ID = 'virtual:content-late';
const LATE_RESOLVED = '\0' + LATE_ID;
const JOURNAL_ID = 'virtual:content-journal';
const JOURNAL_RESOLVED = '\0' + JOURNAL_ID;
/**
 * Balance sections only features that load after startup read (B43, ADR 0048): served apart, beside
 * the startup bundle, with the maps. Nothing may read them before boot's `loadMaps()` resolves.
 */
const LATE_BALANCE = [
  'vehicles',
  'fishing',
  'farming',
  'trader',
  'survivors',
  'outposts',
  'campaign',
  'hazards',
  'roster',
  'grid',
  'tides',
  'sites',
  'shipyard',
  'arsenal',
  'levels',
] as const;
/** Kinds whose descriptions only menus show: served apart (ADR 0028), so they load with those menus. */
const TEXT_KINDS = ['items', 'structures', 'tech'] as const;

/**
 * Validates `src/content/<folder>/<name>.json` when the game is bundled and serves the result as
 * `virtual:content`: plain JSON with schema defaults filled in. Invalid content fails the build,
 * the dev server and the tests with every issue listed. Item, structure and tech descriptions are
 * taken out and served as `virtual:content-text` (read through `src/content/text.ts`), which only the
 * menus that show them import: they stay out of the startup bundle. Maps (B31: the biggest content)
 * are served apart too, as `virtual:content-maps`, which boot loads beside the startup bundle; so are
 * the balance sections only after-startup features read (B43), as `virtual:content-late`. The journal
 * (B53: ~80 entries of text) is its own chunk, `virtual:content-journal`, with each map's sets: only
 * the journal feature loads it.
 */
export function contentPlugin(root = join(process.cwd(), 'src/content')): Plugin {
  return {
    name: 'last-light-content',
    resolveId: (id) =>
      ({ [ID]: RESOLVED, [TEXT_ID]: TEXT_RESOLVED, [MAPS_ID]: MAPS_RESOLVED, [LATE_ID]: LATE_RESOLVED, [JOURNAL_ID]: JOURNAL_RESOLVED })[
        id
      ],
    load(id) {
      if (![RESOLVED, TEXT_RESOLVED, MAPS_RESOLVED, LATE_RESOLVED, JOURNAL_RESOLVED].includes(id)) return undefined;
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
      const balance = content.balance as Record<string, unknown>;
      const journal = {
        journal: balance.journal,
        overlays: Object.fromEntries(
          Object.entries(content.overlays).flatMap(([m, o]) => {
            const part = (o as Record<string, unknown>).journal;
            delete (o as Record<string, unknown>).journal;
            return part === undefined ? [] : [[m, part]];
          }),
        ),
      };
      delete balance.journal;
      const maps = { maps: content.entries.maps, overlays: content.overlays };
      content.entries.maps = [];
      content.overlays = {};
      const late = Object.fromEntries(LATE_BALANCE.map((k) => [k, balance[k]]));
      content.balance = Object.fromEntries(
        Object.entries(balance).filter(([k]) => !(LATE_BALANCE as readonly string[]).includes(k)),
      ) as typeof content.balance;
      const out = { [RESOLVED]: content, [TEXT_RESOLVED]: text, [MAPS_RESOLVED]: maps, [LATE_RESOLVED]: late, [JOURNAL_RESOLVED]: journal }[
        id
      ];
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(out))});`;
    },
  };
}
