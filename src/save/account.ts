/**
 * Account-wide carry-over (B52, GAME_PLAN §10 layer 5): skills (perks), known blueprints and cosmetics
 * carry to every new game, on any map. Bases, loot, the backpack, XP and levels stay with their game.
 * It only ever grows: each save adds what that game has; nothing is taken away.
 */
export interface Account {
  perks: string[];
  blueprints: string[];
  /** Cosmetic unlocks: B53's challenges give them (Rook's and Scout's looks, vehicle paints). */
  cosmetics: string[];
}

export const ACCOUNT_KEY = 'last-light:account';
export const EMPTY_ACCOUNT: Account = { perks: [], blueprints: [], cosmetics: [] };

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** The account (empty when there's none, or it can't be read). */
export function readAccount(storage: Storage | null): Account {
  try {
    const raw = JSON.parse(storage?.getItem(ACCOUNT_KEY) ?? 'null') as Partial<Record<keyof Account, unknown>> | null;
    if (!raw || typeof raw !== 'object') return { ...EMPTY_ACCOUNT };
    return { perks: ids(raw.perks), blueprints: ids(raw.blueprints), cosmetics: ids(raw.cosmetics) };
  } catch {
    return { ...EMPTY_ACCOUNT };
  }
}

/** `a` with everything `b` adds: a union, sorted, so the same unlocks always read the same. */
export function mergeAccount(a: Account, b: Partial<Account>): Account {
  const join = (x: string[], y: string[] = []) => [...new Set([...x, ...y])].sort();
  return { perks: join(a.perks, b.perks), blueprints: join(a.blueprints, b.blueprints), cosmetics: join(a.cosmetics, b.cosmetics) };
}

/** Adds a game's unlocks to the stored account; returns the account as stored. */
export function addToAccount(storage: Storage | null, from: Partial<Account>): Account {
  const next = mergeAccount(readAccount(storage), from);
  try {
    storage?.setItem(ACCOUNT_KEY, JSON.stringify(next));
  } catch {
    /* storage refused: the account stays as it was */
  }
  return next;
}
