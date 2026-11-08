import { describe, expect, it } from 'vitest';
import { nightText, type NightStatus } from './nightBanner';

const s = (o: Partial<NightStatus>): NightStatus => ({
  phase: 'dusk',
  wave: 0,
  waves: 2,
  timeLeft: 12.4,
  alive: 0,
  wallsStanding: 18,
  wallsTotal: 18,
  canRepair: false,
  repairing: false,
  backpack: false,
  ...o,
});

describe('night banner text', () => {
  it('counts down dusk and the gap, counts zombies during a wave, and celebrates dawn', () => {
    expect(nightText(s({})).title).toBe('Dusk — they come in 0:12');
    expect(nightText(s({ phase: 'wave', alive: 7, wallsStanding: 15 }))).toEqual({
      title: 'Wave 1 of 2',
      detail: '7 left · Walls 15/18',
      hint: '',
    });
    expect(nightText(s({ phase: 'gap', timeLeft: 65 })).title).toBe('Wave 1 survived — next in 1:05');
    expect(nightText(s({ phase: 'dawn' })).title).toBe('Dawn — you made it through the night');
  });

  it('hints: repairing beats can-repair beats the backpack', () => {
    expect(nightText(s({ canRepair: true, backpack: true })).hint).toBe('Hold E to repair');
    expect(nightText(s({ canRepair: true, repairing: true })).hint).toBe('Repairing…');
    expect(nightText(s({ backpack: true })).hint).toBe('Your backpack is where you fell');
  });
});
