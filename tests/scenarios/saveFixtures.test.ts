import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SAVE_VERSION } from '../../src/save';
import { SaveFileSchema } from '../../src/save/format';
import { migrate } from '../../src/save/migrations';

/**
 * Saves from every shipped build (B58, ADR 0063): the envelope side, headless. Each fixture is a real
 * save a live build wrote (`tools/saves/capture-fixtures.mjs`). The browser test
 * (`tests/e2e/saveFixtures.spec.ts`) checks every slice against the running game.
 */
const DIR = join(import.meta.dirname, '../fixtures/saves/builds');
const names = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));
const read = (name: string): unknown => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));

/** Every build that went live since saving began (B21). B31 and B32 shipped inside B33's merge. */
const SHIPPED = [
  ...['B21', 'B22', 'B23', 'B24', 'B24-p1', 'B24-p0', 'B24-mobile'],
  ...Array.from({ length: 6 }, (_, i) => `B${25 + i}`),
  ...Array.from({ length: 29 }, (_, i) => `B${33 + i}`), // B60 is the release, B61 the audit (B62 added both)
];
const HARBOR = Array.from({ length: 10 }, (_, i) => `B${52 + i}-harbor`);

describe('save fixtures from every shipped build (B58)', () => {
  it('there is one for every build that went live, and one per build with Harbor City', () => {
    expect(names.filter((n) => !n.endsWith('-harbor')).sort()).toEqual([...SHIPPED].sort());
    expect(names.filter((n) => n.endsWith('-harbor')).sort()).toEqual([...HARBOR].sort());
  });

  it.each(names)('%s migrates to this version with a valid envelope for a world that exists', (name) => {
    const out = migrate(read(name));
    expect(out.version).toBe(SAVE_VERSION);
    const r = v.safeParse(SaveFileSchema, out);
    expect(r.success ? 'ok' : r.issues.map((i) => i.message).join('; ')).toBe('ok');
    if (r.success) {
      expect(CONTENT.nights.has(r.output.night)).toBe(true);
      expect(Object.keys(r.output.game).length).toBeGreaterThanOrEqual(10);
    }
  });
});
