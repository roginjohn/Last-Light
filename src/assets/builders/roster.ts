import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { character, type CharacterRig } from './characters';

const CH = { role: 'char' } as const;

/** A crowd-LOD walker build to start each late archetype from. */
const base = (k: BuildKit, shirt: string): CharacterRig => character(k, 'walker', { lod: 'crowd', shirt, phase: 0, stride: 0 });

/**
 * The Crawler (B45, mockup 10): a walker on its belly, dragging itself on its arms, head up. The
 * whole body is pitched forward from the feet and pulled back so its middle sits on the entity.
 */
export function crawlerRig(k: BuildKit, shirt: string): CharacterRig {
  const r = base(k, shirt);
  r.body.rotation.x = 1.35;
  r.body.position.set(0, 0.1, -1.15);
  r.head.rotation.x = -1.05;
  for (const a of r.arms) a.rotation.x = -1.35;
  for (const f of r.forearms) f.rotation.x = -0.35;
  return r;
}

/** The Screamer (B45): thin, head thrown back, mouth open, arms pulled down and back. */
export function screamerRig(k: BuildKit, shirt: string): CharacterRig {
  const r = base(k, shirt);
  r.torso.scale.set(0.85, 1, 0.9);
  r.head.rotation.x = -0.5;
  r.head.add(at(k.mesh(box(0.11, 0.09, 0.02), '#2A1F1D', CH), 0, 0.12, 0.135));
  r.arms.forEach((a, i) => a.rotation.set(0.35, 0, (i ? 1 : -1) * 0.3));
  for (const f of r.forearms) f.rotation.x = -0.5;
  return r;
}

/** The Bloater (B45): a swollen, sickly belly with pustules, arms held out from it. */
export function bloaterRig(k: BuildKit, shirt: string): CharacterRig {
  const r = base(k, shirt);
  const belly = k.mesh(new THREE.IcosahedronGeometry(0.4, 1), '#9DAE6A', CH);
  belly.scale.set(1.05, 1.05, 0.95);
  r.torso.add(at(belly, 0, 0.3, 0.1));
  for (const [x, y, z] of [
    [0.18, 0.42, 0.42],
    [-0.2, 0.25, 0.43],
    [0.05, 0.12, 0.45],
  ] as const)
    r.torso.add(at(k.mesh(box(0.08, 0.08, 0.06), '#C9C25A', CH), x, y, z));
  r.arms.forEach((a, i) => a.rotation.set(-0.9, 0, (i ? 1 : -1) * 0.45));
  return r;
}

/** The armored walker (B45, from about night 15): scrap plates on the chest and shoulders, a bucket helmet. */
export function armoredRig(k: BuildKit, shirt: string): CharacterRig {
  const r = base(k, shirt);
  r.torso.add(at(k.mesh(box(0.5, 0.42, 0.06), '#7C7F80', CH), 0, 0.38, 0.15, 0, 0, 0.05));
  r.torso.add(at(k.mesh(box(0.48, 0.3, 0.05), '#6A6458', CH), 0, 0.4, -0.15));
  for (const a of r.arms) a.add(at(k.mesh(box(0.17, 0.12, 0.18), '#6E7072', CH), 0, -0.02, 0));
  r.head.add(at(k.mesh(box(0.29, 0.14, 0.3), '#6E7072', CH), 0, 0.36, 0));
  return r;
}
