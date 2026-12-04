import { describe, expect, it } from 'vitest';
import { chooseMap, MAP_KEY, mapIndex, noteMap, pickMap, slotOf } from './mapChoice';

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
const maps = ['pinewood', 'harbor'];
const q = (s: string) => new URLSearchParams(s);

describe('map choice (B52)', () => {
  it('?map= wins, then the last chosen map, then the first; unknown maps are ignored', () => {
    const s = storage();
    expect(chooseMap(q(''), s, maps)).toBe('pinewood');
    pickMap(s, 'harbor');
    expect(s.getItem(MAP_KEY)).toBe('harbor');
    expect(chooseMap(q(''), s, maps)).toBe('harbor');
    expect(chooseMap(q('map=pinewood'), s, maps)).toBe('pinewood');
    expect(chooseMap(q('map=atlantis'), s, maps)).toBe('harbor');
    pickMap(s, 'gone');
    expect(chooseMap(q(''), s, maps)).toBe('pinewood');
    expect(chooseMap(q(''), null, maps)).toBe('pinewood');
  });

  it('each map has its own save slot; the first map keeps the slot it always had', () => {
    expect(slotOf('pinewood', 'pinewood')).toBe('slot-1');
    expect(slotOf('harbor', 'pinewood')).toBe('harbor-1');
  });

  it('the index keeps each map’s last saved day, and forgets a map whose save is gone', () => {
    const s = storage();
    noteMap(s, 'pinewood', 7);
    noteMap(s, 'harbor', 2);
    noteMap(s, 'pinewood', 8);
    expect(Object.fromEntries(Object.entries(mapIndex(s)).map(([k, v]) => [k, v.day]))).toEqual({ pinewood: 8, harbor: 2 });
    noteMap(s, 'harbor', null);
    expect(Object.keys(mapIndex(s))).toEqual(['pinewood']);
  });
});
