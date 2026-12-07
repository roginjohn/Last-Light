/**
 * Item containers (B13, BUILD_PLAN.md §6): fixed slots holding stacks. Every operation either
 * applies completely or changes nothing, and none creates or destroys items: a fuzz test checks
 * that the total of every item is the same before and after any sequence of operations.
 */

/** A mod fitted to a weapon (B50): its item id, and shots left for one that wears out (a silencer). */
interface StackMod {
  id: string;
  left?: number | undefined;
}

/** One slot's contents. `durability` is for single items that wear (weapons, tools); 0 otherwise. */
export interface Stack {
  item: string;
  count: number;
  durability: number;
  /** Mods fitted to a weapon (B50). */
  mods?: StackMod[] | undefined;
}

/** What containers need to know about an item. */
export interface ItemRules {
  /** Most of this item one slot holds. */
  stackOf(item: string): number;
}

export class Container {
  readonly slots: (Stack | null)[];

  constructor(
    readonly id: string,
    size: number,
    /** Whether `item` may sit in `slot` (equipment slots take one kind each). */
    readonly accepts: (item: string, slot: number) => boolean = () => true,
  ) {
    this.slots = new Array<Stack | null>(size).fill(null);
  }

  get size(): number {
    return this.slots.length;
  }

  /** Adds empty slots at the end (a bigger backpack, B20). Never shrinks. */
  grow(size: number): void {
    while (this.slots.length < size) this.slots.push(null);
  }

  /** Slots in use. */
  get used(): number {
    return this.slots.reduce((n, s) => n + (s ? 1 : 0), 0);
  }

  count(item: string): number {
    return this.slots.reduce((n, s) => n + (s?.item === item ? s.count : 0), 0);
  }

  /** How many of `item` would fit (topping up stacks, then empty slots). */
  room(item: string, rules: ItemRules): number {
    const max = rules.stackOf(item);
    let n = 0;
    this.slots.forEach((s, i) => {
      if (!s) n += this.accepts(item, i) ? max : 0;
      else if (s.item === item && max > 1) n += max - s.count;
    });
    return n;
  }

  /** Adds up to `count`; returns how many didn't fit. Tops up existing stacks first. */
  add(item: string, count: number, rules: ItemRules, durability = 0): number {
    const max = rules.stackOf(item);
    let left = count;
    if (max > 1)
      for (const s of this.slots) {
        if (left <= 0) break;
        if (s?.item !== item) continue;
        const n = Math.min(left, max - s.count);
        s.count += n;
        left -= n;
      }
    for (let i = 0; i < this.slots.length && left > 0; i++) {
      if (this.slots[i] || !this.accepts(item, i)) continue;
      const n = Math.min(left, max);
      this.slots[i] = { item, count: n, durability };
      left -= n;
    }
    return left;
  }

  /** Removes up to `count` of `item` (newest slots first); returns how many were removed. */
  remove(item: string, count: number): number {
    let left = count;
    for (let i = this.slots.length - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s?.item !== item) continue;
      const n = Math.min(left, s.count);
      s.count -= n;
      left -= n;
      if (s.count === 0) this.slots[i] = null;
    }
    return count - left;
  }
}

const valid = (c: Container, slot: number) => Number.isInteger(slot) && slot >= 0 && slot < c.size;

/**
 * Moves `count` (default: the whole stack) from one slot to another:
 * - into an empty slot (a split when `count` is less than the stack)
 * - onto the same item, topping it up as far as the stack limit allows (the rest stays)
 * - onto a different item: the two whole stacks swap, if each may sit in the other's slot
 * Returns how many moved (0 = nothing changed).
 */
/** Debug only (tests): adds an item; when the container is full, its last slot's stack is thrown away to make room. */
export function forceAdd(c: Container, item: string, count: number, rules: ItemRules, durability: number): boolean {
  if (c.slots.every(Boolean)) c.slots[c.slots.length - 1] = null;
  return c.add(item, count, rules, durability) < count;
}

export function moveStack(from: Container, fromSlot: number, to: Container, toSlot: number, rules: ItemRules, count?: number): number {
  if (!valid(from, fromSlot) || !valid(to, toSlot) || (from === to && fromSlot === toSlot)) return 0;
  const src = from.slots[fromSlot];
  if (!src) return 0;
  const n = count === undefined ? src.count : Math.floor(count);
  if (n < 1 || n > src.count) return 0;
  const dst = to.slots[toSlot];
  if (!dst) {
    if (!to.accepts(src.item, toSlot)) return 0;
    to.slots[toSlot] = { ...src, count: n };
    take(from, fromSlot, n);
    return n;
  }
  if (dst.item === src.item && rules.stackOf(src.item) > 1) return merge(from, fromSlot, dst, n, rules.stackOf(src.item));
  return swap(from, fromSlot, to, toSlot, n);
}

/** Tops `dst` up with up to `n` from the source slot, as far as the stack limit allows. */
function merge(from: Container, fromSlot: number, dst: Stack, n: number, max: number): number {
  const moved = Math.min(n, max - dst.count);
  if (moved <= 0) return 0;
  dst.count += moved;
  take(from, fromSlot, moved);
  return moved;
}

/** Different items (or unstackable ones): whole stacks swap, if each may sit in the other's slot. */
function swap(from: Container, fromSlot: number, to: Container, toSlot: number, n: number): number {
  const src = from.slots[fromSlot],
    dst = to.slots[toSlot];
  if (!src || !dst || n !== src.count || !to.accepts(src.item, toSlot) || !from.accepts(dst.item, fromSlot)) return 0;
  to.slots[toSlot] = src;
  from.slots[fromSlot] = dst;
  return n;
}

/** Moves as much of a stack as fits into another container (topping up, then empty slots). Returns how many moved. */
export function quickMove(from: Container, fromSlot: number, to: Container, rules: ItemRules): number {
  if (!valid(from, fromSlot) || from === to) return 0;
  const src = from.slots[fromSlot];
  if (!src) return 0;
  const n = Math.min(src.count, to.room(src.item, rules));
  if (n <= 0) return 0;
  const left = to.add(src.item, n, rules, src.durability);
  take(from, fromSlot, n - left);
  return n - left;
}

function take(c: Container, slot: number, n: number): void {
  const s = c.slots[slot];
  if (!s) return;
  s.count -= n;
  if (s.count <= 0) c.slots[slot] = null;
}
