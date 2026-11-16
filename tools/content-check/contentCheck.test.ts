import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { expect, it } from 'vitest';
import { buildContent, formatIssues } from '../../src/content/validate';

/**
 * `npm run content` (BUILD_PLAN.md §7): validates every file under `src/content/` straight from
 * disk, so a stray, misplaced or unparsable file fails CI even if the game's loader would skip it.
 */
const ROOT = join(import.meta.dirname, '../../src/content');
const CODE = /^(index|registry|assemble|slots|text|validate\w*)(\.test)?\.ts$|^virtual\.d\.ts$|^schemas\//;

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
}

it('all game content is valid', () => {
  const files: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const abs of walk(ROOT)) {
    const rel = relative(ROOT, abs).split(sep).join('/');
    if (CODE.test(rel)) continue;
    if (!rel.endsWith('.json')) {
      problems.push(`  content/${rel}: only JSON data belongs here`);
      continue;
    }
    try {
      files[rel] = JSON.parse(readFileSync(abs, 'utf8'));
    } catch (e) {
      problems.push(`  content/${rel}: invalid JSON (${(e as Error).message})`);
    }
  }
  const { content, issues } = buildContent(files);
  const report = [...problems, ...(issues.length ? [formatIssues(issues)] : [])].join('\n');
  expect(report, `content check failed:\n${report}`).toBe('');
  const c = content;
  if (!c) return;
  console.info(
    `content-check: ${Object.keys(files).length} files · ${c.items.size} items · ${c.weapons.size} weapons · ${c.zombies.size} zombies · ${c.loot.size} loot tables · ${c.spawns.size} spawn groups`,
  );
});
