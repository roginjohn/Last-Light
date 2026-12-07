import { describe, expect, it } from 'vitest';
import { HINT_GAP, HintQueue } from './hintRules';

describe('field notes queue (B65)', () => {
  it('shows a hint at once, then at most one every 90 s, in the order asked', () => {
    const q = new HintQueue();
    q.ask('stamina');
    q.ask('hunger');
    expect(q.next(10)).toBe('stamina');
    expect(q.next(10 + HINT_GAP - 1)).toBeNull();
    expect(q.next(10 + HINT_GAP)).toBe('hunger');
    expect(q.next(1000)).toBeNull();
  });

  it('shows each hint once a game, including ones from the save', () => {
    const q = new HintQueue(['brute', 'nonsense']);
    q.ask('brute');
    expect(q.next(0)).toBeNull();
    q.ask('scout');
    q.ask('scout');
    expect(q.next(0)).toBe('scout');
    q.ask('scout');
    expect(q.next(500)).toBeNull();
    expect(q.has('brute')).toBe(true);
  });
});
