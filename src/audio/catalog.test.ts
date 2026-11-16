import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOP_FILES, SFX_FILES, SOUNDS } from './catalog';

const ROOT = join(__dirname, '..', '..');
const sources = JSON.parse(readFileSync(join(ROOT, 'tools/audio/sources.json'), 'utf8')) as {
  sfx: Record<string, [string, string, ...number[]][]>;
  loops: Record<string, [string, string, ...number[]]>;
};

describe('audio catalog (B29)', () => {
  it('every sound has its takes on disk, and every file on disk is a sound', () => {
    const listed = [...Object.values(SFX_FILES).flat(), ...Object.values(LOOP_FILES)];
    for (const f of listed) expect(existsSync(join(ROOT, 'public', f)), f).toBe(true);
    const onDisk = readdirSync(join(ROOT, 'public/audio')).map((f) => `audio/${f}`);
    expect(onDisk.sort()).toEqual([...listed].sort());
    for (const id of Object.keys(SOUNDS)) expect(SFX_FILES[id as keyof typeof SFX_FILES]?.length, id).toBeGreaterThan(0);
  });

  it('the catalogue matches the build’s sources, and CREDITS names every pack used (all CC0)', () => {
    expect(Object.keys(SFX_FILES).sort()).toEqual(Object.keys(sources.sfx).sort());
    expect(Object.keys(LOOP_FILES).sort()).toEqual(Object.keys(sources.loops).sort());
    const credits = readFileSync(join(ROOT, 'docs/CREDITS.md'), 'utf8');
    const packs = new Set([
      ...Object.values(sources.sfx).flatMap((f) => f.map((x) => x[0])),
      ...Object.values(sources.loops).map((x) => x[0]),
    ]);
    for (const p of packs) expect(credits, p).toMatch(new RegExp(`opengameart\\.org/content/${p}\\) \\| [^|]+ \\| CC0 \\|`));
  });

  it('volumes and ranges are sane; UI sounds are never placed in the world', () => {
    for (const [id, d] of Object.entries(SOUNDS)) {
      expect(d.vol, id).toBeGreaterThan(0);
      expect(d.vol, id).toBeLessThanOrEqual(1);
      expect(d.max, id).toBeGreaterThanOrEqual(1);
      if (d.bus === 'ui') expect(d.range, id).toBe(0);
    }
  });
});
