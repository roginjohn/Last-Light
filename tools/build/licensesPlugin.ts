import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** The served file players (and the in-game credits) open: every runtime library's licence, in full. */
export const LICENSES_FILE = 'THIRD_PARTY_LICENSES.txt';

type Pkg = { name: string; version: string; license?: string; homepage?: string; dependencies?: Record<string, string> };

const readJson = (path: string): Pkg => JSON.parse(readFileSync(path, 'utf8')) as Pkg;

/** The licence text a package ships (LICENSE, LICENSE.md, LICENCE.txt…), or null. */
function licenseText(dir: string): string | null {
  const name = readdirSync(dir).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
  return name ? readFileSync(join(dir, name), 'utf8').trim() : null;
}

/**
 * The text of THIRD_PARTY_LICENSES.txt for a project root: each runtime dependency (package.json's
 * `dependencies`, the code that ships to players) with its version, licence and full licence text.
 * Throws if one ships without a licence file, so a new dependency can't slip out unlicensed.
 */
export function licensesText(root: string): string {
  const deps = Object.keys(readJson(join(root, 'package.json')).dependencies ?? {}).sort();
  const parts = deps.map((dep) => {
    const dir = join(root, 'node_modules', dep);
    if (!existsSync(dir)) throw new Error(`licenses: ${dep} is not installed`);
    const pkg = readJson(join(dir, 'package.json'));
    const text = licenseText(dir);
    if (!text) throw new Error(`licenses: ${dep} ships no licence file`);
    return [`${pkg.name} ${pkg.version} (${pkg.license ?? 'see below'})`, pkg.homepage ?? '', '', text]
      .filter((l, i) => l || i === 2)
      .join('\n');
  });
  const head = [
    'Last Light: third-party licences',
    '',
    'The libraries below ship with the game. The game’s art is made in code; its sounds and music are',
    'CC0 (public domain) recordings from OpenGameArt.org, credited in the game (Pause → Help → Credits).',
  ].join('\n');
  return [head, ...parts].join(`\n\n${'='.repeat(78)}\n\n`) + '\n';
}

/** Writes THIRD_PARTY_LICENSES.txt into the build (B60, ADR 0065). */
export function licensesPlugin(): Plugin {
  let root = process.cwd();
  return {
    name: 'last-light-licenses',
    apply: 'build',
    configResolved(c) {
      root = c.root;
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: LICENSES_FILE, source: licensesText(root) });
    },
  };
}
