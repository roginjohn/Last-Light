import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN_CREDITS } from './enCredits';

/** The authors column of docs/CREDITS.md's generated audio table ("Fantozzi (Submitted by qubodup )" counts both). */
function creditedAuthors(): Set<string> {
  const md = readFileSync(join(import.meta.dirname, '../../../docs/CREDITS.md'), 'utf8');
  const table = md.slice(md.indexOf('<!-- audio:start'), md.indexOf('<!-- audio:end'));
  const names = table
    .split('\n')
    .filter((l) => l.startsWith('| ['))
    .flatMap((l) => (l.split('|')[2] ?? '').replace(')', '').split('(Submitted by'))
    .map((n) => n.trim())
    .filter(Boolean);
  return new Set(names);
}

describe('in-game credits (B60)', () => {
  it('names every sound author in docs/CREDITS.md, and no one else', () => {
    expect([...EN_CREDITS.authors].sort()).toEqual([...creditedAuthors()].sort());
  });

  it('lists every runtime library in package.json', () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '../../../package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const shown = EN_CREDITS.libraries.map(([name]) => name.toLowerCase()).join(' ');
    for (const dep of Object.keys(pkg.dependencies)) {
      const name = dep === '@preact/signals' ? 'preact signals' : dep === 'three' ? 'three.js' : dep;
      expect(shown, dep).toContain(name.toLowerCase());
    }
  });
});
