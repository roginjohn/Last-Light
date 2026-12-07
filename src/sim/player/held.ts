import type { Content } from '../../content';
import type { GRIPS } from '../../content/schemas';
import type { Simulation } from '../simulation';

export type Grip = (typeof GRIPS)[number];

/**
 * How an item sits in Rook's hand (B63), or null if he can't hold it: a weapon's own grip or its
 * class's (melee blunt → blunt, melee edged → blade, ranged → long), or a holdable tool's grip.
 */
export function gripOf(content: Content, id: string): Grip | null {
  const item = content.items.has(id) ? content.items.get(id) : null;
  if (!item) return null;
  if (item.grip) return item.grip;
  if (item.category !== 'weapon' || !content.weapons.has(id)) return null;
  const w = content.weapons.get(id);
  return w.class === 'ranged' ? 'long' : w.damageType === 'blunt' ? 'blunt' : 'blade';
}

/** Every item Rook can hold, weapons first (content order): what the hand slot needs a model for. */
export function wieldables(content: Content): string[] {
  return content.items.all.filter((i) => gripOf(content, i.id) !== null).map((i) => i.id);
}

/** What Rook's hands are doing (B63). */
export type HeldKind = 'empty' | 'melee' | 'ranged' | 'tool' | 'rod' | 'vehicle';

/** One answer to "what is he holding?", read by the renderer, the HUD and tests. */
export interface Held {
  kind: HeldKind;
  /** The item in his weapon hand ("" for none). */
  item: string;
  /** How it sits in the hand (null with empty hands or in a vehicle). */
  grip: Grip | null;
  /** The item in his other hand, the lit flashlight ("" for none). */
  off: string;
}

/** A system that has the hand right now (a swing, fishing's rod, a search's tool), or null to pass. */
export type HandClaim = (eid: number) => { kind: HeldKind; item: string } | null;

interface Hands {
  content: Content;
  claims: { priority: number; claim: HandClaim }[];
  off: ((eid: number) => string)[];
}

const hands = new WeakMap<Simulation, Hands>();

/** Starts the hand's claims for a simulation (the player module does, B63). */
export function initHands(sim: Simulation, content: Content): void {
  hands.set(sim, { content, claims: [], off: [] });
}

/**
 * Gives a system the hand while its claim returns something: the highest priority wins. Riding (100)
 * and a swing (90) are the player's; fishing 80, a search's tool 70, the inventory's choice 10.
 */
export function claimHand(sim: Simulation, priority: number, claim: HandClaim): void {
  const h = hands.get(sim);
  if (!h) return;
  h.claims.push({ priority, claim });
  h.claims.sort((a, b) => b.priority - a.priority);
}

/** Puts an item in the other hand while `off` returns it (the flashlight while it's on). */
export function claimOffHand(sim: Simulation, off: (eid: number) => string): void {
  hands.get(sim)?.off.push(off);
}

const EMPTY: Held = { kind: 'empty', item: '', grip: null, off: '' };

/**
 * What Rook holds this frame (B63), from the inputs the sim already has: riding, the swing in
 * progress, fishing, a search, then the quickbar's choice (the melee weapon, the raised ranged one or
 * a picked tool). Pure: it reads state and changes nothing.
 */
export function heldItem(sim: Simulation, eid: number): Held {
  const h = hands.get(sim);
  if (!h) return EMPTY;
  let off = '';
  for (const o of h.off) off ||= o(eid);
  for (const { claim } of h.claims) {
    const c = claim(eid);
    if (!c) continue;
    if (c.kind === 'vehicle' || c.kind === 'empty' || !c.item)
      return { kind: c.kind, item: '', grip: null, off: c.kind === 'vehicle' ? '' : off };
    return { kind: c.kind, item: c.item, grip: gripOf(h.content, c.item), off };
  }
  return { ...EMPTY, off };
}
