import data from 'virtual:content';
import { assembleContent, type Content, type MapBalance } from './assemble';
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
  CONTENT.maps = new Registry('maps', maps.maps);
  overlays = maps.overlays;
}

let overlays: Record<string, MapBalance> = {};
/** The base balance's map (Pinewood): the one without an overlay. */
let baseMap = '';

/** The maps there are to play (B52), the base map first. Needs `loadMaps()`. */
export function playableMaps(): string[] {
  baseMap ||= CONTENT.balance.world.map;
  return [baseMap, ...Object.keys(overlays).filter((m) => m !== baseMap && CONTENT.maps.has(m))];
}

/**
 * `content` with map `id`'s balance (B52, ADR 0057): each section the map names is merged over the
 * base's (its top-level keys replace the base's), and a section it turns off is gone. A new object:
 * `content` itself is left as it is. The base map, or a map with no overlay, is `content` unchanged.
 */
export function overlaid(content: Content, id: string, from: Record<string, MapBalance> = overlays): Content {
  const o = from[id];
  if (!o) return content;
  const base = content.balance as Record<string, unknown>;
  const balance = Object.fromEntries(
    Object.keys({ ...base, ...o })
      .filter((k) => o[k as keyof MapBalance] !== null)
      .map((k) => {
        const part = o[k as keyof MapBalance];
        return [k, part ? { ...(base[k] as object | undefined), ...part } : base[k]];
      }),
  );
  return { ...content, balance: balance as Content['balance'] };
}

/** Plays map `id` (B52): its balance goes into `CONTENT` before the game is built (boot, once). Needs `loadMaps()`. */
export function applyMap(id: string): void {
  baseMap ||= CONTENT.balance.world.map;
  const b = overlaid(CONTENT, id).balance as Record<string, unknown>;
  const into = CONTENT.balance as Record<string, unknown>;
  for (const k of Object.keys(into)) if (!(k in b)) Reflect.deleteProperty(into, k);
  Object.assign(into, b);
}
export type { Content } from './assemble';
export type { Balance, Zombie } from './schemas';
