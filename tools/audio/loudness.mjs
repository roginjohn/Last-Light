// Loudness check (B29, ADR 0034, GAME_PLAN §18): every shipped sound's true peak is at most -1 dBTP,
// and every loop (ambience, music) is within 2 LU of -24 LUFS integrated. Needs ffmpeg; without it
// the check says so and passes (CI images have it). Run with `npm run loudness`.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'public/audio';
const has = spawnSync('ffmpeg', ['-version']).status === 0;
if (!has) {
  console.info('loudness: ffmpeg not found, skipped');
  process.exit(0);
}
const loop = (f) => /^(amb|mus)-/.test(f);
const problems = [];
let n = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith('.m4a'))) {
  const out = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', join(DIR, f), '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
    encoding: 'utf8',
  }).stderr;
  const summary = out.slice(out.lastIndexOf('Summary:'));
  const peak = Number(/Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(summary)?.[1] ?? 0);
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1] ?? 0);
  if (peak > -1) problems.push(`${f}: true peak ${peak} dBTP (max -1)`);
  if (loop(f) && Math.abs(lufs + 24) > 2) problems.push(`${f}: ${lufs} LUFS (want -24 ± 2)`);
  n++;
}
if (problems.length) {
  console.error(`loudness: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.info(`loudness: ${n} files ok (true peak ≤ -1 dBTP; loops at -24 LUFS ± 2)`);
