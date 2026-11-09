import { describe, expect, it } from 'vitest';
import { clockText, formatHour, type ClockStatus, type NightStatus } from './clockText';

const clock = (o: Partial<ClockStatus>): ClockStatus => ({
  day: 3,
  time: '15:40',
  phase: 'day',
  phaseLeft: 192,
  cycle: 0.4,
  segments: [0.5, 0.1, 0.35, 0.05],
  ...o,
});
const night = (o: Partial<NightStatus>): NightStatus => ({
  phase: 'waiting',
  night: 3,
  big: false,
  wave: 0,
  waves: 2,
  timeLeft: 0,
  alive: 0,
  wallsStanding: 18,
  wallsTotal: 18,
  canRepair: false,
  repairing: false,
  backpack: false,
  ...o,
});

describe('clock card text (B12)', () => {
  it('names the night at night (B19; the card tags Big Nights)', () => {
    expect(clockText(clock({ phase: 'night', time: '22:10' }), night({ phase: 'wave', night: 7, big: true })).title).toBe(
      'Night 7 · 22:10',
    );
    expect(clockText(clock({ phase: 'night', time: '22:10' }), night({ phase: 'wave' })).title).toBe('Night 3 · 22:10');
  });

  it('counts down to the next phase', () => {
    expect(clockText(clock({}), null)).toEqual({ title: 'Day 3 · 15:40', detail: 'Dusk in 3:12', hint: '' });
    expect(clockText(clock({ phase: 'dusk', phaseLeft: 65 }), night({})).detail).toBe('Night falls in 1:05 · Walls 18/18');
    expect(clockText(clock({ phase: 'night', phaseLeft: 30 }), null).detail).toBe('Dawn in 0:30');
    expect(clockText(clock({ phase: 'dawn', phaseLeft: 20 }), night({ phase: 'dawn' })).detail).toBe(
      'You made it through the night · morning in 0:20 · Walls 18/18',
    );
  });

  it('during a night the waves take over the detail line', () => {
    const c = clock({ phase: 'night' });
    expect(clockText(c, night({ phase: 'wave', wave: 1, alive: 7, wallsStanding: 15 })).detail).toBe('Wave 2 of 2 · 7 left · Walls 15/18');
    expect(clockText(c, night({ phase: 'gap', timeLeft: 8 })).detail).toBe('Wave 1 survived · next in 0:08 · Walls 18/18');
    expect(clockText(clock({ phase: 'night', phaseLeft: 31 }), night({ phase: 'clear' })).detail).toBe(
      'Waves held · dawn in 0:31 · Walls 18/18',
    );
    expect(clockText(c, night({ backpack: true })).hint).toBe('Your backpack is where you fell');
  });

  it('formats clock hours', () => {
    expect(formatHour(6)).toBe('06:00');
    expect(formatHour(15 + 40 / 60 + 1e-9)).toBe('15:40');
    expect(formatHour(23.999)).toBe('23:59');
  });
});
