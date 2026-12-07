import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../assets';
import { heldModel } from '../../assets/builders/held';
import { CONTENT } from '../../content';
import { gripOf, wieldables, type Grip } from '../../sim/player/held';
import { applyPose } from '../anim/pose';
import type { Animator } from '../anim/animator';
import { HandSlot } from './handSlot';
import { createRookVisual } from './player';

const GOLDEN = 'tests/baseline/held-grips.json';
const kit = new BuildKit('held-golden');
const POSES = { idle: 0, walk: 1.6, run: 5.5 } as const;
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;

/** Where the held model sits around Rook for one item, after a second of each carry pose. */
function carry(id: string, grip: Grip): Record<string, number[]> {
  const root = createRookVisual();
  const a = root.userData.anim as { animator: Animator; grip: THREE.Object3D; offGrip: THREE.Object3D; rig: never; rest: never };
  const slot = new HandSlot(grip === 'light' ? a.offGrip : a.grip);
  for (let i = 0; i < 30; i++) slot.update(1 / 60, id, grip, (x, g) => heldModel(kit, x, g));
  const model = slot.model;
  if (!model) throw new Error(`${id}: nothing in the hand`);
  const out: Record<string, number[]> = {};
  for (const [pose, speed] of Object.entries(POSES)) {
    a.animator.reset();
    a.animator.setLocomotion(speed, false);
    a.animator.snap();
    let p = a.animator.update(0);
    for (let i = 0; i < 60; i++) p = a.animator.update(1 / 60);
    applyPose(a.rig, a.rest, p);
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(model);
    out[pose] = [...box.getCenter(new THREE.Vector3()).toArray(), ...box.getSize(new THREE.Vector3()).toArray()].map(r2);
  }
  return out;
}

describe('carry poses per grip (B63 goldens)', () => {
  it('every grip sits in the hand as recorded', () => {
    const byGrip = new Map<Grip, string>();
    for (const id of wieldables(CONTENT)) {
      const g = gripOf(CONTENT, id);
      if (g && !byGrip.has(g)) byGrip.set(g, id);
    }
    const now: Record<string, unknown> = {};
    for (const [grip, id] of [...byGrip].sort(([x], [y]) => x.localeCompare(y))) now[`${grip}:${id}`] = carry(id, grip);
    if (process.env.UPDATE_GOLDENS || !existsSync(GOLDEN)) writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`);
    expect(now).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
    // Melee weapons hang from the weapon hand at his side, below the shoulder, in every carry pose.
    for (const [key, poses] of Object.entries(now) as [string, Record<string, number[]>][])
      if (/^(blunt|blade|heavy):/.test(key))
        for (const [pose, v] of Object.entries(poses)) expect(v[1], `${key} ${pose}`).toBeLessThan(1.4);
  });
});
