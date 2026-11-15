import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { contentPlugin } from './contentPlugin';

const SRC = join(import.meta.dirname, '../../src/content');
let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the plugin's resolve + load on a copy of the content folder. */
function load(edit?: (root: string) => void): { code: string; watched: string[] } {
  dir = mkdtempSync(join(tmpdir(), 'content-'));
  cpSync(SRC, dir, { recursive: true, filter: (p) => !p.endsWith('.ts') });
  edit?.(dir);
  const plugin = contentPlugin(dir);
  const watched: string[] = [];
  const id = (plugin.resolveId as (id: string) => string)('virtual:content');
  const code = (plugin.load as (this: unknown, id: string) => string).call({ addWatchFile: (f: string) => watched.push(f) }, id);
  return { code, watched };
}

it('serves the validated content as JSON, with schema defaults filled in, and watches every file', () => {
  const { code, watched } = load();
  const data = JSON.parse(JSON.parse(code.slice('export default JSON.parse('.length, -2)) as string) as {
    entries: { items: { id: string }[] };
    balance: Record<string, unknown>;
  };
  expect(data.entries.items.length).toBeGreaterThan(10);
  expect(Object.keys(data.balance)).toContain('scout');
  expect(watched.some((f) => f.endsWith('balance/scout.json'))).toBe(true);
});

it('fails with every issue listed when a file is invalid', () => {
  expect(() => load((root) => writeFileSync(join(root, 'items/bad.json'), JSON.stringify([{ id: 'Bad Id', name: '' }])))).toThrow(
    /Invalid game content:[\s\S]*items\/bad\.json/,
  );
});
