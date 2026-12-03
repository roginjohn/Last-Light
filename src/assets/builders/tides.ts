import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * Horde Tides' props (B47, mockup 29): the lures Rook sets down (a firework battery, a looping
 * radio, a pumpkin pile), the charge on a bridge, and the broken stub of a blown deck. They load with
 * the tides' chunk. Lights a render blinks sit at `userData.led` (local position).
 */

/** A firework battery: a squat cardboard box of tubes with a fuse. */
export function fireworkBox(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.42, 0.3, 0.42), '#B8322A', { roughness: 0.8 }), 0, 0.15, 0));
  for (let i = 0; i < 9; i++)
    g.add(
      at(
        k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), '#2b2420'),
        -0.13 + (i % 3) * 0.13,
        0.31,
        -0.13 + Math.floor(i / 3) * 0.13,
      ),
    );
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 4), '#d6c27a', { castShadow: false }), 0.24, 0.2, 0, 0, 0, 0.9));
  g.userData.led = new THREE.Vector3(0, 0.4, 0);
  g.name = 'tide-firework';
  return g;
}

/** A battered transistor radio with its aerial up. */
export function loopRadio(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.5, 0.3, 0.18), '#6B5A44', { roughness: 0.7 }), 0, 0.15, 0));
  g.add(at(k.mesh(box(0.22, 0.2, 0.02), '#2a2622'), -0.1, 0.16, 0.1));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), PALETTE.steel, { metalness: 0.5 }), 0.15, 0.2, 0.1, 0, Math.PI / 2));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.7, 4), PALETTE.steel, { castShadow: false }), 0.2, 0.62, 0, 0, 0, -0.25));
  g.userData.led = new THREE.Vector3(0.15, 0.08, 0.1);
  g.name = 'tide-radio';
  return g;
}

/** Pumpkins heaped up to rot. */
export function pumpkinPile(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  const spots = [
    [0, 0.22, 0, 0.28],
    [0.38, 0.18, 0.1, 0.24],
    [-0.32, 0.2, 0.18, 0.26],
    [0.08, 0.18, -0.36, 0.22],
    [0.05, 0.5, 0.05, 0.2],
  ] as const;
  for (const [x, y, z, r] of spots) {
    const p = k.mesh(new THREE.SphereGeometry(r, 10, 7), k.pick(['#D2691E', '#C25A17', '#9A6A2E']), { roughness: 0.75 });
    p.scale.y = 0.75;
    g.add(at(p, x, y, z));
    g.add(at(k.mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 5), '#4F5A2A'), x, y + r * 0.75, z));
  }
  g.userData.led = new THREE.Vector3(0, 0.6, 0);
  g.name = 'tide-pile';
  return g;
}

/** A charge strapped to a bridge's deck: a bundle of cans, tape, wires to a timer. */
export function bridgeCharge(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  for (const dx of [-0.16, 0, 0.16]) g.add(at(k.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 10), '#8D2E22'), dx, 0.18, 0));
  g.add(at(k.mesh(box(0.5, 0.06, 0.2), '#B9A27A'), 0, 0.2, 0));
  g.add(at(k.mesh(box(0.16, 0.1, 0.1), '#22272a'), 0, 0.41, 0));
  g.userData.led = new THREE.Vector3(0.05, 0.47, 0.05);
  g.name = 'tide-charge';
  return g;
}

/** What's left of a blown deck at one bank: splintered planks hanging into the water. */
export function brokenDeck(k: BuildKit, width: number, len: number): THREE.Group {
  const g = new THREE.Group();
  const wood = '#5b432c';
  g.add(at(k.mesh(box(width, 0.12, len), wood, { roughness: 0.95 }), 0, 0, len / 2));
  for (let i = 0; i < 5; i++) {
    const w = width / 5;
    const p = k.mesh(box(w * 0.9, 0.08, k.rr(0.6, 1.6)), wood, { roughness: 0.95 });
    p.rotation.x = k.rr(0.3, 0.9);
    g.add(at(p, -width / 2 + w * (i + 0.5), -0.3, len + 0.3));
  }
  g.name = 'tide-broken-deck';
  return g;
}
