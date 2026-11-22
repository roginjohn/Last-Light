import { describe, expect, it } from 'vitest';
import { CONTENT } from '../content';
import { MapDraft } from './mapDraft';

const def = CONTENT.maps.get('pinewood');

describe('the map editor’s draft (B31)', () => {
  it('paints kits onto layout cells but never over hand-placed tiles or off the map', () => {
    const d = new MapDraft(def);
    expect(d.kitAt(0, 0)).toBe('forest');
    expect(d.paint(0, 0, 'quarry')).toBe(true);
    expect(d.kitAt(0, 0)).toBe('quarry');
    expect(d.paint(5, 5, 'quarry')).toBe(false); // the street, placed by hand
    expect(d.kitAt(5, 5)).toBe('street');
    expect(d.paint(12, 0, 'quarry')).toBe(false);
    expect(d.paint(1, 0, 'no-such-kit')).toBe(false);
    expect(def.layout[0]?.[0]).toBe('F'); // the content itself is untouched
  });

  it('gives a kit without a legend character one when it is first painted', () => {
    const d = new MapDraft(def);
    expect(Object.values(d.def.legend)).not.toContain('street');
    expect(d.paint(0, 11, 'street')).toBe(true);
    expect(d.kitAt(0, 11)).toBe('street');
    expect(d.issues()).toEqual([]);
  });

  it('adds, moves, turns and removes kit props on a half-metre grid inside the tile', () => {
    const d = new MapDraft(def);
    const n = d.props('meadow').length;
    const i = d.addProp('meadow', 'crate', 10.26, 60);
    expect(d.props('meadow')[i]).toMatchObject({ kind: 'crate', x: 10.5, z: 47.5 });
    d.moveProp('meadow', i, 3.1, 4.9);
    d.turnProp('meadow', i);
    expect(d.props('meadow')[i]).toMatchObject({ x: 3, z: 5, rot: 1.5708 });
    d.removeProp('meadow', i);
    expect(d.props('meadow')).toHaveLength(n);
  });

  it('exports the map as its content file, which passes the content checks', () => {
    const d = new MapDraft(def);
    d.paint(3, 3, 'campground');
    const back = JSON.parse(d.json()) as (typeof def)[];
    expect(back).toHaveLength(1);
    expect(back[0]?.layout[3]?.[3]).toBe('A');
    expect(d.issues()).toEqual([]);
  });
});
