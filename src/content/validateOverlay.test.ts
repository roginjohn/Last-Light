import { describe, expect, it } from 'vitest';
import { overlaid } from '.';
import { assembleContent } from './assemble';
import { parseContent } from './validate';
import { base, list } from './validateFixture';

/** The fixture with a second map, `tiny2`, and an overlay that plays it. */
function withOverlay(balance: Record<string, unknown>): Record<string, unknown> {
  const files = base();
  const map = list(files, 'maps/a.json')[0];
  files['maps/b.json'] = [{ ...map, id: 'tiny2', seed: 'tiny2' }];
  files['overlays/tiny2.json'] = { map: 'tiny2', balance: { world: { map: 'tiny2', night: 'n1' }, ...balance } };
  return files;
}
/** The parsed content, and the game's balance on `map`. */
function played(files: Record<string, unknown>, map: string) {
  const { content } = parseContent(files);
  if (!content) throw new Error('fixture failed');
  return { overlays: content.overlays, balance: overlaid(assembleContent(content), map, content.overlays).balance };
}
const issues = (files: Record<string, unknown>) => parseContent(files).issues.map((i) => `${i.file} ${i.where}: ${i.message}`);

describe('map overlays (B52)', () => {
  it('ship only what the overlay names, merged over the base and validated whole', () => {
    const files = withOverlay({ outposts: { walls: 6 } });
    expect(issues(files)).toEqual([]);
    const { overlays, balance } = played(files, 'tiny2');
    expect(overlays.tiny2?.outposts).toEqual({ walls: 6 });
    expect(balance.world.map).toBe('tiny2');
    expect(balance.outposts?.walls).toBe(6);
    expect(balance.outposts?.size).toBe(12); // the rest of the section is the base's
    expect(played(files, 'tiny').balance.outposts?.walls).toBe(4);
  });

  it('null turns an optional section off; a required one cannot be', () => {
    const { overlays, balance } = played(withOverlay({ outposts: null }), 'tiny2');
    expect(overlays.tiny2?.outposts).toBeNull();
    expect(balance.outposts).toBeUndefined();
    expect(issues(withOverlay({ build: null }))).toContain(
      'overlays/tiny2.json .balance.build: only an optional section can be turned off',
    );
  });

  it('a bad overlay fails the build, reported against the overlay', () => {
    expect(issues(withOverlay({ weird: {} }))).toContain('overlays/tiny2.json .balance.weird: unknown balance section "weird"');
    expect(
      issues(withOverlay({ outposts: { walls: 'six' } })).some((m) => m.startsWith('overlays/tiny2.json .balance.outposts.walls')),
    ).toBe(true);
    expect(issues(withOverlay({ world: { map: 'tiny' } }))).toContain(
      'overlays/tiny2.json .balance.world.map: must name its own map "tiny2"',
    );
    expect(issues(withOverlay({ world: { map: 'tiny2', night: 'n9' } }))).toContain(
      'overlays/tiny2.json .balance.world.night: unknown night "n9"',
    );
    expect(issues(withOverlay({ scavenge: { site: 'mall' } }))).toContain(
      'overlays/tiny2.json .balance.scavenge.site: unknown site "mall"',
    );
    const files = withOverlay({});
    files['overlays/tiny2.json'] = { map: 'atlantis', balance: { world: { map: 'atlantis' } } };
    expect(issues(files)).toContain('overlays/tiny2.json .map: unknown map "atlantis"');
  });
});

describe('decks and ziplines (B52): content checks', () => {
  const withDecks = (decks: unknown[], ziplines: unknown[] = []) => {
    const files = base();
    files['maps/a.json'] = list(files, 'maps/a.json').map((m) => ({ ...m, decks, ziplines }));
    return files;
  };
  const roof = { id: 'r', x: -16, z: 0, w: 8, d: 8, h: 4, stairs: [{ side: 'e', len: 6 }] };

  it('accepts a deck with a stair and a zipline off it', () => {
    expect(issues(withDecks([roof], [{ id: 'z', from: { x: -16, z: 0 }, to: { x: 20, z: 0 } }]))).toEqual([]);
  });

  it('a deck needs a way up that fits and isn’t too steep; a zipline must start on a deck and drop', () => {
    const found = issues(
      withDecks(
        [
          { ...roof, stairs: [] },
          { id: 'b', x: 16, z: 0, w: 6, d: 6, h: 8, stairs: [{ side: 'n', at: 2.5, len: 4 }] },
        ],
        [{ id: 'z', from: { x: 0, z: 0 }, to: { x: 20, z: 0 } }],
      ),
    );
    expect(found).toContain('maps/a.json [0].decks[0].stairs: deck "r" has no way up');
    expect(found).toContain("maps/a.json [0].decks[1].stairs[0]: the stair doesn't fit on side n");
    expect(found).toContain('maps/a.json [0].decks[1].stairs[0].len: too steep: 8 m up over 4 m');
    expect(found).toContain('maps/a.json [0].ziplines[0].from: zipline "z" must start up on a deck');
  });
});
