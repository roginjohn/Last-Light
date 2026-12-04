/**
 * Which map is played (B52, ADR 0057). New game picks one and leaves it here; every boot after that
 * plays it, continuing that map's own save. `?map=` overrides it for a page (tests, links). The index
 * keeps each map's last saved day, for the menus: bases and loot stay with their map.
 */
export const MAP_KEY = 'last-light:map';
const INDEX_KEY = 'last-light:maps';

export type MapIndex = Record<string, { day: number; savedAt: number }>;

/** The map to play: `?map=`, else the one last chosen, else the first; only maps there are. */
export function chooseMap(params: URLSearchParams, storage: Storage | null, playable: readonly string[]): string {
  const first = playable[0] ?? '';
  for (const id of [params.get('map'), read(storage, MAP_KEY)]) if (id && playable.includes(id)) return id;
  return first;
}

/** The IndexedDB slot a map's save lives in: Pinewood keeps the slot it always had. */
export const slotOf = (map: string, base: string): string => (map === base ? 'slot-1' : `${map}-1`);

/** Each map's last saved day. */
export function mapIndex(storage: Storage | null): MapIndex {
  try {
    const raw = JSON.parse(read(storage, INDEX_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: MapIndex = {};
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const e = v as { day?: unknown; savedAt?: unknown };
      if (typeof e.day === 'number' && typeof e.savedAt === 'number') out[id] = { day: e.day, savedAt: e.savedAt };
    }
    return out;
  } catch {
    return {};
  }
}

/** A map was saved on `day` (or its save is gone: null). */
export function noteMap(storage: Storage | null, map: string, day: number | null): void {
  const index = Object.fromEntries(Object.entries(mapIndex(storage)).filter(([id]) => id !== map));
  if (day !== null) index[map] = { day, savedAt: Date.now() };
  write(storage, INDEX_KEY, JSON.stringify(index));
}

/** Plays `map` from the next boot. */
export function pickMap(storage: Storage | null, map: string): void {
  write(storage, MAP_KEY, map);
}

function read(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function write(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    /* storage refused: the choice lasts this page only */
  }
}
