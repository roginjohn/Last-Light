import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LICENSES_FILE, licensesText } from './licensesPlugin';

function project(deps: Record<string, { license?: string; file?: string }>): string {
  const root = mkdtempSync(join(tmpdir(), 'll-lic-'));
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({ name: 'game', version: '1.0.0', dependencies: Object.fromEntries(Object.keys(deps).map((d) => [d, '1'])) }),
  );
  for (const [name, d] of Object.entries(deps)) {
    const dir = join(root, 'node_modules', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '2.3.4', license: d.license }));
    if (d.file) writeFileSync(join(dir, d.file), `${name} licence text`);
  }
  return root;
}

describe('third-party licences (B60)', () => {
  it('lists every runtime dependency with its version, licence and full text', () => {
    const text = licensesText(project({ zeta: { license: 'MIT', file: 'LICENSE' }, alpha: { license: 'MPL-2.0', file: 'LICENSE.md' } }));
    expect(text).toContain('alpha 2.3.4 (MPL-2.0)');
    expect(text).toContain('alpha licence text');
    expect(text).toContain('zeta licence text');
    expect(text.indexOf('alpha')).toBeLessThan(text.indexOf('zeta'));
  });

  it('refuses a dependency that ships no licence file', () => {
    expect(() => licensesText(project({ nolicence: { license: 'MIT' } }))).toThrow(/ships no licence/);
  });

  it("covers this game's own dependencies", () => {
    const text = licensesText(process.cwd());
    for (const dep of ['three', 'bitecs', 'valibot', 'preact', '@preact/signals']) expect(text).toContain(`${dep} `);
    expect(LICENSES_FILE).toBe('THIRD_PARTY_LICENSES.txt');
  });
});
