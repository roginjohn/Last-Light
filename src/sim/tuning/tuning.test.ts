import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, DIFFICULTY } from '../../core/difficulty';
import { CONTENT } from '../../content';
import { planNight } from '../director/plan';
import { CAMPAIGN } from '../run';
import { BANDS } from './bands';
import { simulateCampaign, TYPICAL } from './campaign';
import { dailyIncome, daysFor, expectedYield } from './economy';
import { outOfBands, runHarness } from './harness';
import { nightOutcome, startWalls, type Defender } from './hold';

const ROOK: Defender = { ...TYPICAL.rook, weapons: ['machete'] };
const plan = (night: number) =>
  planNight(CONTENT, 'first-night', { night, rating: 30, loudSeconds: 40, weakest: { x: 25, z: 1 }, gate: { x: 25, z: -1 } });

describe('economy curves (B57)', () => {
  it('expected yields come from the loot tables: rolls × weight share × mean count', () => {
    const t = CONTENT.loot.get('rock-loot');
    const total = t.entries.reduce((n, e) => n + e.weight, 0);
    const stone = t.entries.find((e) => e.item === 'stone')!;
    expect(expectedYield(CONTENT, 'rock-loot').stone).toBeCloseTo((t.rolls * stone.weight * (stone.min + stone.max)) / 2 / total);
    expect(expectedYield(CONTENT, 'rock-loot', 2).stone).toBeCloseTo(2 * expectedYield(CONTENT, 'rock-loot').stone!);
  });

  it('a typical day pays for a wall upgrade or two, and a mast takes a few days', () => {
    const day = dailyIncome(CONTENT, TYPICAL.searches);
    expect(day.logs).toBeUndefined(); // sawn into planks
    expect(day.planks).toBeGreaterThan(20);
    expect(daysFor(day, CONTENT.structures.get('scrap-wall').cost)).toBeLessThan(1.5);
    const mast = daysFor(day, CONTENT.balance.campaign?.mast.cost ?? []);
    expect(mast).toBeGreaterThan(1);
    expect(mast).toBeLessThan(4);
  });
});

describe('can this wall hold (B57)', () => {
  it('walls alone fall to night 1; with Rook defending they hold', () => {
    const walls = startWalls(CONTENT, 'pinewood-home');
    expect(nightOutcome(CONTENT, 'pinewood-home', walls, plan(1), null).held).toBe(false);
    const o = nightOutcome(CONTENT, 'pinewood-home', walls, plan(1), ROOK);
    expect(o.held).toBe(true);
    expect(o.down).toBe(false);
  });

  it('tougher walls, more light, more help: never worse', () => {
    const wood = startWalls(CONTENT, 'pinewood-home');
    const concrete = wood.map((w) => (w.structure === 'wood-wall' ? { ...w, structure: 'concrete-wall', hp: 360 } : w));
    const p = plan(10);
    const weak = nightOutcome(CONTENT, 'pinewood-home', wood, p, ROOK);
    expect(nightOutcome(CONTENT, 'pinewood-home', concrete, p, ROOK).breaches).toBeLessThanOrEqual(weak.breaches);
    expect(nightOutcome(CONTENT, 'pinewood-home', wood, p, { ...ROOK, slow: 0.6 }).breaches).toBeLessThanOrEqual(weak.breaches);
    expect(nightOutcome(CONTENT, 'pinewood-home', wood, p, { ...ROOK, allies: 10, traps: 300 }).hurt).toBeLessThanOrEqual(weak.hurt);
  });
});

describe('the campaign harness (B57)', () => {
  it('one campaign is deterministic by seed and ends in a rescue, a loss or the cap', () => {
    const a = simulateCampaign(CONTENT, 'first-night', CAMPAIGN, 7);
    expect(simulateCampaign(CONTENT, 'first-night', CAMPAIGN, 7)).toEqual(a);
    expect(['rescued', 'lost', 'stalled']).toContain(a.outcome);
    if (a.outcome === 'rescued') expect(a.nights).toBe(a.final);
    expect(simulateCampaign(CONTENT, 'first-night', { ...CAMPAIGN, permadeath: true }, 7).downs).toBeLessThanOrEqual(1);
  });

  it.each(DIFFICULTIES)(
    '100 seeded campaigns on %s land within its bands',
    (d) => {
      const report = runHarness(CONTENT, 'first-night', { ...CAMPAIGN, ...DIFFICULTY[d], difficulty: d }, 100);
      expect(report.runs).toBe(100);
      expect(outOfBands(report, BANDS[d])).toEqual([]);
    },
    60_000,
  );
});
