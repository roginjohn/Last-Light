// Hard file-size limit (BUILD_PLAN.md §4.2): 600 lines fails, 400 warns.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOTS = ['src', 'tests', 'tools'];
const SKIP = [/node_modules/, /tools[\\/]mockups/];
const SOFT = 400,
  HARD = 600;
let failed = 0,
  warned = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (SKIP.some((r) => r.test(p))) continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|mjs|js|cjs)$/.test(name)) {
      const lines = readFileSync(p, 'utf8').split('\n').length;
      if (lines > HARD) {
        console.error(`✖ ${relative('.', p)}: ${lines} lines (hard limit ${HARD})`);
        failed++;
      } else if (lines > SOFT) {
        console.warn(`⚠ ${relative('.', p)}: ${lines} lines (soft limit ${SOFT})`);
        warned++;
      }
    }
  }
}
for (const r of ROOTS) {
  try {
    walk(r);
  } catch {
    /* folder may not exist yet */
  }
}
console.info(`file-size: ${failed} over hard limit, ${warned} over soft limit`);
process.exit(failed ? 1 : 0);
