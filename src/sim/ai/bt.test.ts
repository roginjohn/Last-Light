import { describe, expect, it } from 'vitest';
import { action, condition, inverter, selector, sequence, Status } from './bt';

type Agent = { log: string[]; hungry: boolean; foodLeft: number };
const agent = (o: Partial<Agent> = {}): Agent => ({ log: [], hungry: true, foodLeft: 2, ...o });
const eat = action<Agent>('eat', (a) => {
  a.log.push('eat');
  a.foodLeft--;
  return a.foodLeft > 0 ? Status.Running : Status.Success;
});
const idle = action<Agent>('idle', (a) => (a.log.push('idle'), Status.Success));
const tree = selector<Agent>('root', [sequence('feed', [condition('hungry', (a) => a.hungry), eat]), idle]);

describe('behavior trees (B09)', () => {
  it('a selector takes the first branch that does not fail', () => {
    const a = agent({ hungry: false });
    expect(tree.tick(a)).toBe(Status.Success);
    expect(a.log).toEqual(['idle']);
  });

  it('a sequence stops at a failing or running child; multi-tick actions return Running', () => {
    const a = agent();
    expect(tree.tick(a)).toBe(Status.Running);
    expect(tree.tick(a)).toBe(Status.Success);
    expect(a.log).toEqual(['eat', 'eat']);
  });

  it('is reactive: a running branch is dropped when its condition stops holding', () => {
    const a = agent({ foodLeft: 5 });
    expect(tree.tick(a)).toBe(Status.Running);
    a.hungry = false;
    expect(tree.tick(a)).toBe(Status.Success);
    expect(a.log).toEqual(['eat', 'idle']);
  });

  it('an inverter flips success and failure but not running', () => {
    expect(inverter(condition<Agent>('t', () => true)).tick(agent())).toBe(Status.Failure);
    expect(inverter(condition<Agent>('f', () => false)).tick(agent())).toBe(Status.Success);
    expect(inverter(action<Agent>('r', () => Status.Running)).tick(agent())).toBe(Status.Running);
  });

  it('an empty selector fails and an empty sequence succeeds', () => {
    expect(selector<Agent>('s', []).tick(agent())).toBe(Status.Failure);
    expect(sequence<Agent>('q', []).tick(agent())).toBe(Status.Success);
  });
});
