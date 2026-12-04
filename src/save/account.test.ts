import { describe, expect, it } from 'vitest';
import { ACCOUNT_KEY, addToAccount, mergeAccount, readAccount } from './account';

function storage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('account-wide carry-over (B52)', () => {
  it('reads empty when there is none, or it is unreadable', () => {
    const s = storage();
    expect(readAccount(s)).toEqual({ perks: [], blueprints: [], cosmetics: [] });
    s.setItem(ACCOUNT_KEY, '{not json');
    expect(readAccount(s).perks).toEqual([]);
    s.setItem(ACCOUNT_KEY, JSON.stringify({ perks: ['a', 3, null], blueprints: 'x' }));
    expect(readAccount(s)).toEqual({ perks: ['a'], blueprints: [], cosmetics: [] });
    expect(readAccount(null).blueprints).toEqual([]);
  });

  it('only ever grows: a union, sorted, that never loses an unlock', () => {
    const a = { perks: ['quiet-hands', 'deep-pockets'], blueprints: ['fire-axe'], cosmetics: [] };
    const merged = mergeAccount(a, { perks: ['deep-pockets', 'brawler'], blueprints: [] });
    expect(merged.perks).toEqual(['brawler', 'deep-pockets', 'quiet-hands']);
    expect(merged.blueprints).toEqual(['fire-axe']);
    // A game that learned less (a fresh map) never takes anything away.
    expect(mergeAccount(merged, { perks: [], blueprints: [] })).toEqual(merged);
  });

  it('adding the same game twice changes nothing (saves are idempotent)', () => {
    const s = storage();
    const game = { perks: ['b', 'a'], blueprints: ['r'] };
    const once = addToAccount(s, game);
    expect(addToAccount(s, game)).toEqual(once);
    expect(readAccount(s)).toEqual({ perks: ['a', 'b'], blueprints: ['r'], cosmetics: [] });
  });

  it('a storage that refuses writes leaves the account as it was', () => {
    const s = storage();
    addToAccount(s, { perks: ['a'] });
    s.setItem = () => {
      throw new Error('quota');
    };
    expect(addToAccount(s, { perks: ['b'] }).perks).toEqual(['a', 'b']);
    expect(readAccount(s).perks).toEqual(['a']);
  });
});
