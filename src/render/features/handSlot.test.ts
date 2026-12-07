import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { HandSlot, LOWER_S, RAISE_S } from './handSlot';
import { WeaponSnap } from './weaponSnap';

const DT = 1 / 60;
const run = (slot: HandSlot, id: string, seconds: number, source: Parameters<HandSlot['update']>[3]) => {
  for (let t = 0; t < seconds - 1e-9; t += DT) slot.update(DT, id, id ? 'blunt' : null, source);
};
const stick = () => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05)));
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
  head.position.y = -0.4;
  g.add(head);
  return g;
};

describe('hand slot (B63)', () => {
  it('lowers over 0.12 s, swaps at the bottom, raises over 0.18 s: shown within 0.3 s', () => {
    const slot = new HandSlot(new THREE.Group());
    const source = vi.fn(() => stick());
    run(slot, 'bat', LOWER_S - 0.02, source);
    expect(slot.shown).toBe('');
    expect(slot.lowered).toBeGreaterThan(0.7);
    run(slot, 'bat', 0.03, source);
    expect(slot.shown).toBe('bat');
    expect(slot.lowered).toBeCloseTo(1, 1);
    run(slot, 'bat', RAISE_S, source);
    expect(slot.lowered).toBe(0);
    expect(LOWER_S + RAISE_S).toBeLessThanOrEqual(0.3);
  });

  it('builds each model once and keeps it', () => {
    const parent = new THREE.Group();
    const slot = new HandSlot(parent);
    const source = vi.fn(() => stick());
    for (const id of ['bat', 'axe', 'bat', 'axe', 'bat']) run(slot, id, 0.4, source);
    expect(source).toHaveBeenCalledTimes(2);
    expect(parent.children).toHaveLength(2);
    expect(parent.children.filter((c) => c.visible)).toHaveLength(1);
  });

  it('empties the hand, waits for the models to load, and shows startup models at once', () => {
    const bar = stick();
    const slot = new HandSlot(new THREE.Group(), { crowbar: bar });
    expect(bar.visible).toBe(false);
    run(slot, 'crowbar', 0.3, null);
    expect(slot.shown).toBe('crowbar');
    expect(bar.visible).toBe(true);
    run(slot, 'bat', 1, null); // the chunk isn't in yet: the hand waits at the bottom
    expect(slot.shown).toBe('crowbar');
    expect(slot.lowered).toBe(1);
    run(slot, 'bat', 0.3, () => stick());
    expect(slot.shown).toBe('bat');
    expect(bar.visible).toBe(false);
    run(slot, '', 0.3, () => stick());
    expect(slot.shown).toBe('');
    expect(slot.model).toBeNull();
    run(slot, 'nothing', 0.3, () => null); // no model for it: empty hands, no retrying
    expect(slot.shown).toBe('');
    run(slot, 'nothing', 0.3, () => null);
    expect(slot.lowered).toBe(0);
  });

  it('a broken weapon snaps into two halves that drop and go', () => {
    const world = new THREE.Scene();
    const hand = new THREE.Group();
    hand.position.set(0, 1.2, 0);
    world.add(hand);
    const model = stick();
    hand.add(model);
    const snap = new WeaponSnap();
    snap.snap(model, world, 0);
    expect(snap.count).toBe(2);
    const halves = world.children.filter((c) => c !== hand);
    expect(halves).toHaveLength(2);
    expect(halves.map((h) => h.children.length)).toEqual([1, 1]); // the grip end and the head
    for (let i = 0; i < 30; i++) snap.update(DT);
    for (const h of halves) expect(h.position.y).toBeLessThan(1.2);
    for (let i = 0; i < 120; i++) snap.update(DT);
    expect(snap.count).toBe(0);
    expect(world.children).toEqual([hand]);
  });
});
