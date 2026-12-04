import { readAccount } from './account';

/**
 * What Rook and Scout wear (B53): one cosmetic each, from those the account owns. It lives in the
 * browser beside the account (`last-light:look`), the same in every game; a cosmetic changes a look,
 * never a number.
 */
export interface Look {
  rook: string | null;
  scout: string | null;
}

const LOOK_KEY = 'last-light:look';

/** localStorage, or null where it's blocked (private modes, sandboxed frames, tests). */
export function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The cosmetics the account owns. */
export function ownedCosmetics(storage: Storage | null): ReadonlySet<string> {
  return new Set(readAccount(storage).cosmetics);
}

/** What's worn: only what the account owns (anything else reads as nothing). */
export function readLook(storage: Storage | null): Look {
  const owned = ownedCosmetics(storage);
  try {
    const raw = JSON.parse(storage?.getItem(LOOK_KEY) ?? 'null') as Partial<Record<keyof Look, unknown>> | null;
    const pick = (x: unknown) => (typeof x === 'string' && owned.has(x) ? x : null);
    return { rook: pick(raw?.rook), scout: pick(raw?.scout) };
  } catch {
    return { rook: null, scout: null };
  }
}

/** Wears a cosmetic in a slot (null takes it off). One the account doesn't own is refused. Returns the look. */
export function wear(storage: Storage | null, slot: keyof Look, id: string | null): Look {
  const look = readLook(storage);
  if (id !== null && !ownedCosmetics(storage).has(id)) return look;
  const next = { ...look, [slot]: id };
  try {
    storage?.setItem(LOOK_KEY, JSON.stringify(next));
  } catch {
    /* storage refused: the look lasts until the page closes */
  }
  return next;
}
