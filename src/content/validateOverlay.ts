import type * as v from 'valibot';
import type { ContentData } from './assemble';
import { BALANCE_SCHEMAS, type Balance, type Overlay } from './schemas';

type ContentIssue = { file: string; where: string; message: string };
/** Parses one section with its schema, reporting into the issue list; undefined when it fails. */
export type ParseSection = (schema: v.GenericSchema, data: unknown, file: string, where: string) => unknown;

/** A map's night setup and street sites exist (B52: each map's overlay names its own). */
function checkPlayed(
  balance: Partial<Record<string, unknown>>,
  known: { nights: ReadonlySet<string>; sites: ReadonlySet<string> },
  file: string,
  issues: ContentIssue[],
): void {
  const world = balance.world as Balance['world'] | undefined;
  if (world && !known.nights.has(world.night))
    issues.push({ file, where: '.balance.world.night', message: `unknown night "${world.night}"` });
  const site = (balance.scavenge as Balance['scavenge'] | undefined)?.site;
  if (site && !known.sites.has(site)) issues.push({ file, where: '.balance.scavenge.site', message: `unknown site "${site}"` });
}

/**
 * A map's overlay (B52, ADR 0057): each section it names is merged over the base balance's (its
 * top-level keys replace the base's) and validated whole; `null` turns an optional section off. Then
 * every cross-check (`cross`) runs again on the map's own balance, its findings reported against the
 * overlay. What ships is only what the overlay names, with defaults filled in; the game merges it
 * over the base balance at boot.
 */
function checkOverlay(
  file: string,
  overlay: Overlay,
  balance: Partial<Record<string, unknown>>,
  known: { nights: ReadonlySet<string>; sites: ReadonlySet<string>; maps: ReadonlySet<string> },
  cross: (merged: Partial<Record<string, unknown>>, found: ContentIssue[]) => void,
  parse: ParseSection,
  issues: ContentIssue[],
): ContentData['overlays'][string] {
  if (!known.maps.has(overlay.map)) issues.push({ file, where: '.map', message: `unknown map "${overlay.map}"` });
  const off = new Set<string>();
  const changed: Record<string, unknown> = {};
  const shipped: Record<string, Record<string, unknown> | null> = {};
  for (const [section, value] of Object.entries(overlay.balance)) {
    const schema = (BALANCE_SCHEMAS as Record<string, v.GenericSchema>)[section];
    const where = `.balance.${section}`;
    if (!schema) {
      issues.push({ file, where, message: `unknown balance section "${section}"` });
    } else if (value === null) {
      if (schema.type !== 'optional') issues.push({ file, where, message: 'only an optional section can be turned off' });
      off.add(section);
      shipped[section] = null;
    } else {
      const full = parse(schema, { ...(balance[section] as object | undefined), ...value }, file, where) as
        Record<string, unknown> | undefined;
      if (!full) continue;
      changed[section] = full;
      shipped[section] = Object.fromEntries(Object.keys(value).map((k) => [k, full[k]]));
    }
  }
  const merged = Object.fromEntries(Object.entries({ ...balance, ...changed }).filter(([k]) => !off.has(k))) as Partial<
    Record<string, unknown>
  >;
  const world = merged.world as Balance['world'] | undefined;
  if (world?.map !== overlay.map) issues.push({ file, where: '.balance.world.map', message: `must name its own map "${overlay.map}"` });
  const found: ContentIssue[] = [];
  cross(merged, found);
  checkPlayed(merged, known, file, issues);
  for (const i of found) issues.push({ file, where: `(${i.file})${i.where}`, message: i.message });
  return shipped;
}

type Listed = Readonly<Record<'nights' | 'sites' | 'maps', readonly { entry: { id: string } }[]>>;
const ids = (list: readonly { entry: { id: string } }[]): Set<string> => new Set(list.map((e) => e.entry.id));

/** Every map overlay, checked; what ships for each map, keyed by map id. */
export function checkOverlays(
  overlays: readonly { file: string; overlay: Overlay }[],
  balance: Partial<Record<string, unknown>>,
  collected: Listed,
  cross: (merged: Partial<Record<string, unknown>>, found: ContentIssue[]) => void,
  parse: ParseSection,
  issues: ContentIssue[],
): ContentData['overlays'] {
  const known = { nights: ids(collected.nights), sites: ids(collected.sites), maps: ids(collected.maps) };
  const maps: ContentData['overlays'] = {};
  for (const { file, overlay } of overlays) maps[overlay.map] = checkOverlay(file, overlay, balance, known, cross, parse, issues);
  return maps;
}
