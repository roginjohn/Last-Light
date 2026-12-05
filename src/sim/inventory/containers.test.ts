import { describe, expect, it } from 'vitest';
import { Rng } from '../../core/rng';
import { Container, moveStack, quickMove, type ItemRules } from './containers';

const STACK: Record<string, number> = { nails: 200, cloth: 50, bandage: 10, crowbar: 1, bat: 1, cap: 1 };
const rules: ItemRules = { stackOf: (i) => STACK[i] ?? 1 };
/** Equipment-like: slot 0 takes caps, slot 1 takes weapons. */
const gear = () => new Container('equipment', 2, (item, slot) => (slot === 0 ? item === 'cap' : item === 'crowbar' || item === 'bat'));

describe('containers: stacking and capacity', () => {
  it('add tops up existing stacks, then fills empty slots, and returns what did not fit', () => {
    const c = new Container('bag', 3);
    expect(c.add('nails', 150, rules)).toBe(0);
    expect(c.add('nails', 100, rules)).toBe(0); // 200 + 50
    expect(c.slots.map((s) => s?.count)).toEqual([200, 50, undefined]);
    expect(c.add('crowbar', 2, rules)).toBe(1); // one free slot left, crowbars don't stack
    expect(c.room('nails', rules)).toBe(150);
    expect(c.add('nails', 999, rules)).toBe(849);
    expect(c.count('nails')).toBe(400);
    expect(c.used).toBe(3);
  });

  it('remove takes from the newest slots first', () => {
    const c = new Container('bag', 3);
    c.add('cloth', 70, rules);
    expect(c.remove('cloth', 30)).toBe(30);
    expect(c.slots.map((s) => s?.count)).toEqual([40, undefined, undefined]);
    expect(c.remove('cloth', 99)).toBe(40);
    expect(c.used).toBe(0);
  });
});

describe('containers: moves are atomic', () => {
  it('moves, splits, merges up to the stack limit, and swaps different items', () => {
    const a = new Container('a', 4),
      b = new Container('b', 4);
    a.add('nails', 190, rules);
    b.add('nails', 30, rules);
    b.add('crowbar', 1, rules, 77);
    expect(moveStack(b, 0, a, 0, rules)).toBe(10); // tops a's stack up to 200; 20 stay
    expect([a.slots[0]?.count, b.slots[0]?.count]).toEqual([200, 20]);
    expect(moveStack(b, 0, a, 1, rules, 5)).toBe(5); // split into an empty slot
    expect(moveStack(b, 1, a, 0, rules)).toBe(1); // crowbar onto nails: whole stacks swap
    expect(a.slots[0]).toEqual({ item: 'crowbar', count: 1, durability: 77 });
    expect(b.slots[1]?.count).toBe(200);
  });

  it('refuses anything that would not fully make sense, changing nothing', () => {
    const a = new Container('a', 2),
      g = gear();
    a.add('nails', 50, rules);
    a.add('cap', 1, rules);
    const before = JSON.stringify([a.slots, g.slots]);
    expect(moveStack(a, 0, g, 0, rules)).toBe(0); // nails aren't a cap
    expect(moveStack(a, 0, a, 0, rules)).toBe(0); // onto itself
    expect(moveStack(a, 0, a, 1, rules, 10)).toBe(0); // part of a stack can't swap
    expect(moveStack(a, 0, a, 1, rules, 51)).toBe(0); // more than there is
    expect(moveStack(a, 0, a, 9, rules)).toBe(0); // no such slot
    expect(moveStack(a, 1, g, 1, rules)).toBe(0); // a cap isn't a weapon
    expect(JSON.stringify([a.slots, g.slots])).toBe(before);
    expect(moveStack(a, 1, g, 0, rules)).toBe(1); // a cap is a cap
  });

  it('quick-move puts as much as fits, keeping the rest', () => {
    const a = new Container('a', 1),
      b = new Container('b', 1);
    a.add('cloth', 50, rules);
    b.add('cloth', 40, rules);
    expect(quickMove(a, 0, b, rules)).toBe(10);
    expect([a.slots[0]?.count, b.slots[0]?.count]).toEqual([40, 50]);
    expect(quickMove(a, 0, b, rules)).toBe(0);
  });
});

describe('containers: fuzz (B13 done-when: no item can be duplicated or lost)', () => {
  it('10,000 random moves, splits, merges, swaps and quick-moves keep every total and every rule', () => {
    const rng = new Rng('inventory-fuzz');
    const cs = [new Container('backpack', 12), new Container('stash', 20), gear()];
    const items = Object.keys(STACK);
    for (const c of cs.slice(0, 2)) for (const it of items) c.add(it, rng.int(1, 120), rules, it === 'crowbar' || it === 'bat' ? 50 : 0);
    const totals = () => Object.fromEntries(items.map((it) => [it, cs.reduce((n, c) => n + c.count(it), 0)]));
    const expected = totals();
    for (let i = 0; i < 10_000; i++) {
      const from = rng.pick(cs),
        to = rng.pick(cs);
      const fs = rng.int(0, from.size), // one past the end on purpose: invalid slots must be refused
        ts = rng.int(0, to.size);
      const roll = rng.next();
      if (roll < 0.6) moveStack(from, fs, to, ts, rules, rng.next() < 0.5 ? undefined : rng.int(0, 60));
      else if (roll < 0.85) quickMove(from, fs, to, rules);
      else if (roll < 0.95) {
        // Paired add/remove (what looting and using will do): the totals change by exactly what's reported.
        const it = rng.pick(items);
        const added = rng.int(1, 30) - from.add(it, 0, rules);
        const kept = added - from.add(it, added, rules);
        expected[it] = (expected[it] ?? 0) + kept;
      } else {
        const it = rng.pick(items);
        expected[it] = (expected[it] ?? 0) - from.remove(it, rng.int(1, 30));
      }
      for (const c of cs)
        c.slots.forEach((s, slot) => {
          if (!s) return;
          expect(s.count).toBeGreaterThan(0);
          expect(s.count).toBeLessThanOrEqual(rules.stackOf(s.item));
          expect(c.accepts(s.item, slot)).toBe(true);
        });
    }
    expect(totals()).toEqual(expected);
  }, 30_000); // 10,000 steps: about 2 s alone, past the default 5 s when the whole suite shares the cores
});
