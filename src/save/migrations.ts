import { CONTENT, type Content } from '../content';
import { siteSlots } from '../world';
import { SAVE_VERSION } from './format';

/** One step up the save format: takes a raw save of version `from` and returns it as `from + 1`. */
export interface Migration {
  from: number;
  migrate(raw: Record<string, unknown>): Record<string, unknown>;
}

type SiteV1 = { state: string; opened: boolean; contents: unknown[]; uses: number; readyAt: number };

/**
 * v1 → v2 (B22, tile deltas): scavenging saved every site of the street in one list; it now saves
 * only the sites that changed, by tile and index within the tile. v1's list is the street's sites in
 * content order (the map's new sites came after them).
 */
export function scavengeToTiles(raw: Record<string, unknown>, content: Content = CONTENT): Record<string, unknown> {
  const game = raw.game as Record<string, unknown> | undefined;
  const list = game?.scavenge;
  if (!game || !Array.isArray(list)) return raw;
  const slots = siteSlots(content);
  const kinds = content.sites.get(content.balance.scavenge.site).lootables.map((l) => content.lootables.get(l.kind));
  const tiles: Record<string, unknown[]> = {};
  (list as SiteV1[]).forEach((s, n) => {
    const slot = slots[n];
    if (!slot || !s || typeof s !== 'object') return;
    const fresh = s.state === 'ready' && !s.opened && s.contents.length === 0 && s.uses === (kinds[n]?.uses ?? 1) && s.readyAt === 0;
    if (!fresh) (tiles[slot.tile] ??= []).push({ i: slot.i, ...s });
  });
  return { ...raw, game: { ...game, scavenge: tiles } };
}

/**
 * The migration chain (B21, BUILD_PLAN §5.16). Each format change adds a step here and a fixture
 * of the old version in `tests/fixtures/saves/`, which must keep loading.
 */
const MIGRATIONS: readonly Migration[] = [{ from: 1, migrate: (raw) => scavengeToTiles(raw) }];

/**
 * Brings a raw save up to `target` one step at a time. Throws on a save from the future or a gap in
 * the chain (both mean this build can't read it).
 */
export function migrate(raw: unknown, steps: readonly Migration[] = MIGRATIONS, target = SAVE_VERSION): Record<string, unknown> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('not a save');
  let out = raw as Record<string, unknown>;
  let version = typeof out.version === 'number' ? out.version : NaN;
  if (!Number.isInteger(version) || version < 1) throw new Error('no save version');
  if (version > target) throw new Error(`save version ${version} is newer than this game (${target})`);
  while (version < target) {
    const step = steps.find((m) => m.from === version);
    if (!step) throw new Error(`no migration from save version ${version}`);
    out = { ...step.migrate(out), version: version + 1 };
    version++;
  }
  return out;
}
