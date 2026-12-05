import { describe, expect, it } from 'vitest';
import { marksOf, stepNumber, stepOf, TEACH_STEPS, type Mark } from './tutorialSteps';

const step = (...marks: Mark[]) => stepOf(new Set(marks), false);

describe('tutorial steps (B59)', () => {
  it('teaches move, search, craft, build in order, then waits for dusk', () => {
    expect(step()).toBe('move');
    expect(step('moved')).toBe('search');
    expect(step('moved', 'looted')).toBe('craft');
    expect(step('moved', 'looted', 'crafted')).toBe('build');
    expect(step('moved', 'looted', 'crafted', 'built')).toBe('ready');
  });

  it('never asks again for something already done out of order', () => {
    expect(step('built')).toBe('move');
    expect(step('moved', 'built')).toBe('search');
    expect(step('moved', 'built', 'looted')).toBe('craft');
  });

  it('dusk starts the test whatever is left; dawn ends it', () => {
    expect(step('dusk')).toBe('night');
    expect(step('moved', 'dusk')).toBe('night');
    expect(step('dusk', 'dawn')).toBe('done');
  });

  it('a skip ends it at once', () => {
    expect(stepOf(new Set(), true)).toBe('done');
  });

  it('numbers only the teach steps', () => {
    expect(stepNumber('move')).toBe(1);
    expect(stepNumber('build')).toBe(TEACH_STEPS);
    expect(stepNumber('night')).toBe(0);
  });

  it('drops marks it does not know from a saved slice', () => {
    expect([...marksOf(['moved', 'flew', 'dusk'])]).toEqual(['moved', 'dusk']);
  });
});
