import { describe, expect, it } from 'vitest';
import { CONTENT } from '../content';
import { planNight } from '../sim/director/plan';
import type { Report } from '../sim/tuning/harness';
import { reportLines, tuned, verdictLines } from './tunePanel';

const report: Report = {
  runs: 100,
  cleanWin: 0.43,
  rescued: 1,
  medianNight: 13,
  earlyHeld: 0.56,
  midHeld: 0.21,
  bigBreached: 1,
  finalDown: 0.57,
  downs: 0.6,
};

describe('tuning panel (B57)', () => {
  it('tuned() swaps the director and campaign numbers without touching the content', () => {
    const t = tuned(CONTENT, { growth: 1.15, bigNight: 1.7, final: 1.5, horde: 1, loot: 1 });
    expect(t.balance.director.budget.growth).toBe(1.15);
    expect(t.balance.director.bigNight).toBe(1.7);
    expect(t.balance.campaign?.final.scale).toBe(1.5);
    expect(CONTENT.balance.director.budget.growth).toBe(1.1);
    expect(CONTENT.balance.campaign?.final.scale).toBe(1.35);
  });

  it('a report reads as lines and marks what is out of the bands', () => {
    const ok = reportLines(report, 'normal');
    expect(ok[0]).toBe('clean wins 43% · rescued 100% · median night 13');
    expect(ok.at(-1)).toBe('Within the normal bands.');
    const bad = reportLines({ ...report, cleanWin: 0.9 }, 'normal');
    expect(bad[0]).toContain('clean wins 90% ✕');
    expect(bad.at(-1)).toMatch(/^Out of normal bands: cleanWin /);
  });

  it('a verdict names the night, its zombies and both outcomes', () => {
    const plan = planNight(CONTENT, 'first-night', {
      night: 1,
      rating: 30,
      loudSeconds: 40,
      weakest: { x: 25, z: 1 },
      gate: { x: 25, z: -1 },
    });
    const n = plan.waves.reduce((a, w) => a + w.spawns.reduce((b, s) => b + s.count, 0), 0);
    const walls = { waves: [], held: false, breaches: 2, hurt: 0, down: false, walls: [] };
    const lines = verdictLines({ plan, alone: walls, defended: { ...walls, held: true, breaches: 0, hurt: 12.4 } });
    expect(lines).toEqual([
      `Night 1: ${n} zombies in ${plan.waves.length} waves`,
      'Walls alone: 2 walls fall',
      'With Rook defending: hold (takes 12 damage after healing)',
    ]);
  });
});
