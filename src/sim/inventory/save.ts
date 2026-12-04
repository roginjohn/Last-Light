import * as v from 'valibot';
import { S } from '../persist';
import { Container, type Stack } from './containers';

/** A stack copied, its mods too (B50). */
const copy = (x: Stack): Stack => (x.mods ? { ...x, mods: x.mods.map((m) => ({ ...m })) } : { ...x });

/** A container's slots as plain data (B21). */
export const slots = (c: Container): (Stack | null)[] => c.slots.map((x) => (x ? copy(x) : null));

/** Puts saved slots back into a container (it grows to fit). */
export function fill(c: Container, list: readonly (Stack | null)[]): void {
  c.grow(list.length);
  c.slots.forEach((_, i) => (c.slots[i] = list[i] ? copy(list[i]) : null));
}

/** A bag or drop on the ground, back from a save. */
export function bagOf(x: number, z: number, list: readonly (Stack | null)[]): { x: number; z: number; items: Container } {
  const items = new Container('bag', list.length);
  fill(items, list);
  return { x, z, items };
}

const Bag = v.object({ x: S.num, z: S.num, items: v.array(S.slot) });
/** The inventory's save part (B21): every container's slots (the backpack may have grown), the quickbar, bags and drops. */
export const InventorySave = v.object({
  backpack: v.array(S.slot),
  stash: v.nullable(v.array(S.slot)),
  equipment: v.array(S.slot),
  quickbar: v.array(v.string()),
  bags: v.array(Bag),
  drops: v.array(v.object({ ...Bag.entries, age: S.num })),
  /** The ranged weapon is in Rook's hands (B50). */
  raised: v.optional(v.boolean()),
});
