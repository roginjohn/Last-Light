import { describe, expect, it } from 'vitest';
import { CommandQueue } from './commands';

interface TestCommands {
  move: { x: number; z: number };
  jump: undefined;
}

describe('CommandQueue', () => {
  it('returns commands in order and clears on drain', () => {
    const q = new CommandQueue<TestCommands>();
    q.push('move', { x: 1, z: 0 });
    q.push('jump', undefined);
    expect(q.drain().map((c) => c.type)).toEqual(['move', 'jump']);
    expect(q.size).toBe(0);
    expect(q.drain()).toEqual([]);
  });
});
