import { describe, expect, it } from 'vitest';
import { marksOf, partsOf, stepNumber, stepOf, type Mark } from './tutorialSteps';

const on = (day: number, ...marks: Mark[]) => stepOf(new Set(marks), day, false);
const DAY1: Mark[] = ['moved', 'searched', 'equipped', 'fought', 'ate', 'drank', 'crafted', 'gate'];

describe('Tutorial 2.0 steps (B65)', () => {
  it('Day 1 teaches move, search, equip, fight, eat and drink, craft, gate in order, then dusk prep', () => {
    const want = ['move', 'search', 'equip', 'fight', 'eat', 'eat', 'craft', 'gate', 'prep'];
    for (let i = 0; i <= DAY1.length; i++) expect(on(1, ...DAY1.slice(0, i))).toBe(want[i]);
  });

  it('never asks again for something done out of order', () => {
    expect(on(1, 'crafted')).toBe('move');
    expect(on(1, 'moved', 'searched', 'equipped', 'fought', 'ate', 'drank', 'gate')).toBe('craft');
  });

  it('dusk on Day 1 starts the test whatever is left', () => {
    expect(on(1, 'dusk')).toBe('night');
    expect(on(1, 'moved', 'dusk')).toBe('night');
  });

  it('Day 2 teaches Scout (three commands) and water, then leaves the day free', () => {
    expect(on(2)).toBe('scout');
    expect(on(2, 'follow', 'stay')).toBe('scout');
    expect(on(2, 'follow', 'stay', 'guard')).toBe('water');
    expect(on(2, 'follow', 'stay', 'guard', 'sipped', 'refilled')).toBe('free');
  });

  it('Day 3 asks for the mast waypoint; the waypoint or Day 4 ends it', () => {
    expect(on(3)).toBe('mast');
    expect(on(3, 'mast')).toBe('done');
    expect(on(4)).toBe('done');
    expect(on(2, 'mast')).toBe('done');
  });

  it('a skip ends it at once', () => {
    expect(stepOf(new Set(), 1, true)).toBe('done');
  });

  it('numbers the teach steps within their day', () => {
    expect(stepNumber('move')).toEqual({ day: 1, number: 1, of: 7 });
    expect(stepNumber('gate')).toEqual({ day: 1, number: 7, of: 7 });
    expect(stepNumber('water')).toEqual({ day: 2, number: 2, of: 2 });
    expect(stepNumber('mast')).toEqual({ day: 3, number: 1, of: 1 });
    expect(stepNumber('night')).toEqual({ day: 0, number: 0, of: 0 });
  });

  it('counts the parts of a step', () => {
    expect(partsOf('scout', new Set<Mark>(['stay']))).toEqual({ parts: 1, of: 3 });
    expect(partsOf('eat', new Set<Mark>(['ate', 'drank']))).toEqual({ parts: 2, of: 2 });
  });

  it("maps a B59 save's marks onto the new steps and drops unknown ones", () => {
    const seen = marksOf(['moved', 'looted', 'built', 'flew', 'dusk']);
    expect([...seen].sort()).toEqual(['dusk', 'gate', 'moved', 'searched']);
    expect(stepOf(marksOf(['moved', 'looted']), 1, false)).toBe('equip');
  });
});
