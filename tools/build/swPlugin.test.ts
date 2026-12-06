import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { precacheList } from './swPlugin';

describe('swPlugin precache list (B55)', () => {
  it('lists every served file with a content hash, index first; no maps, host config, worker or landing page', () => {
    const dir = mkdtempSync(join(tmpdir(), 'll-sw-'));
    mkdirSync(join(dir, 'assets'));
    mkdirSync(join(dir, 'audio'));
    mkdirSync(join(dir, 'about'));
    for (const [f, body] of [
      ['index.html', '<html>'],
      ['assets/game-a.js', 'a'],
      ['assets/game-a.js.map', '{}'],
      ['audio/hit-1.m4a', 'aac'],
      ['_headers', '/*'],
      ['sw.js', 'old'],
      ['icon-192.png', 'png'],
      ['about/index.html', '<html>'],
    ] as const)
      writeFileSync(join(dir, f), body);
    const list = precacheList(dir);
    expect(list.map((e) => e.url)).toEqual(['index.html', 'assets/game-a.js', 'audio/hit-1.m4a', 'icon-192.png']);
    expect(list.find((e) => e.url === 'audio/hit-1.m4a')?.optional).toBe(true);
    expect(list.find((e) => e.url === 'index.html')?.optional).toBeUndefined();
    const before = list[1]?.rev;
    writeFileSync(join(dir, 'assets/game-a.js'), 'b');
    expect(precacheList(dir)[1]?.rev).not.toBe(before); // a changed file gets a new revision
  });
});
