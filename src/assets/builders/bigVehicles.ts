import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, rbox, type BuildKit } from '../kit';
import type { FilledSlots } from './vehicles';

/**
 * The late-game roster (B49, mockups 25/26): the van, the armored truck and the trawler, and the
 * parts every boat can take (a sail, hull plating, a salvage hook). Built along +x around the origin,
 * like the B34 vehicles: each slot's part is drawn only once it's fitted.
 */

const CYL = (r: number, h: number, seg = 12) => new THREE.CylinderGeometry(r, r, h, seg);
const BODY = { roughness: 0.6, metalness: 0.2 };
const LAMP = { emissive: '#ffd27a', emissiveIntensity: 0.5 };

/** Four (or six) wheels, or the bare hubs a stripped chassis sits on. */
function wheels(k: BuildKit, g: THREE.Group, filled: FilledSlots, xs: readonly number[], W: number, r: number): void {
  for (const x of xs)
    for (const z of [-W / 2, W / 2])
      if (filled.has('wheels')) g.add(at(k.mesh(CYL(r, 0.34, 14), PALETTE.tire), x, r, z, 0, Math.PI / 2));
      else g.add(at(k.mesh(CYL(0.18, 0.2, 8), PALETTE.rust), x, 0.3, z, 0, Math.PI / 2));
}

/** What a road vehicle carries outside: a ram bar, side armor, a light bar on the roof. */
function roadExtras(k: BuildKit, g: THREE.Group, filled: FilledSlots, L: number, W: number, roof: number): void {
  if (filled.has('ram')) {
    g.add(at(k.mesh(box(0.12, 0.55, W + 0.1), PALETTE.steel), L / 2 + 0.12, 0.7, 0));
    for (const z of [-0.6, 0, 0.6]) g.add(at(k.mesh(box(0.3, 0.08, 0.08), PALETTE.steel), L / 2, 0.92, z));
  }
  if (filled.has('armor'))
    for (const z of [-W / 2 - 0.04, W / 2 + 0.04])
      for (const x of [-L * 0.25, L * 0.12]) g.add(at(k.mesh(box(L * 0.32, 0.7, 0.05), PALETTE.rust, { metalness: 0.4 }), x, 1.05, z));
  if (filled.has('lights')) {
    g.add(at(k.mesh(box(0.14, 0.12, W - 0.5), PALETTE.lamp, LAMP), L * 0.3, roof + 0.08, 0));
    for (const z of [-W / 2 + 0.35, W / 2 - 0.35]) g.add(at(k.mesh(box(0.2, 0.2, 0.2), PALETTE.lamp, LAMP), L * 0.3, roof + 0.2, z));
  }
  if (filled.has('battery')) g.add(at(k.mesh(box(0.3, 0.22, 0.2), '#2a2c2e'), L / 2 - 0.4, 0.95, -W / 2 + 0.35));
  if (filled.has('tank')) g.add(at(k.mesh(CYL(0.26, 1.0, 10), PALETTE.steel), -0.3, 0.5, W / 2 - 0.1, 0, 0, Math.PI / 2));
}

/** The van (B49): a boxy long body with a bunk inside, a roof rack when its hold is fitted. */
export function van(k: BuildKit, filled: FilledSlots, paint = '#c9c2a8'): THREE.Group {
  const g = new THREE.Group();
  const L = 5.0,
    W = 2.0,
    roof = 2.35;
  g.add(at(k.mesh(box(L - 0.2, 0.2, 1.2), PALETTE.steel), 0, 0.45, 0));
  g.add(at(k.mesh(rbox(L - 0.9, 1.75, W, 0.1, 1), paint, BODY), -0.35, 1.45, 0));
  g.add(at(k.mesh(rbox(0.9, 1.0, W - 0.04, 0.12, 1), paint, BODY), L / 2 - 0.55, 1.05, 0));
  g.add(at(k.mesh(box(0.08, 0.6, W - 0.3), PALETTE.glass, { roughness: 0.25 }), L / 2 - 0.92, 1.85, 0, 0, 0, -0.3));
  for (const z of [-W / 2 - 0.01, W / 2 + 0.01]) g.add(at(k.mesh(box(0.7, 0.45, 0.02), PALETTE.glass), L / 2 - 1.45, 1.85, z));
  if (filled.has('engine')) g.add(at(k.mesh(box(0.7, 0.4, 0.9), '#5b5f63', { metalness: 0.5 }), L / 2 - 0.5, 0.95, 0));
  else g.add(at(k.mesh(box(0.8, 0.05, W - 0.1), paint, BODY), L / 2 - 0.6, 1.9, 0, 0, 0, 1.0));
  if (filled.has('seat')) g.add(at(k.mesh(box(0.5, 0.45, W - 0.4), '#7a4a3a'), L / 2 - 1.5, 1.2, 0));
  if (filled.has('hold')) {
    g.add(at(k.mesh(box(2.6, 0.06, W - 0.3), PALETTE.steel), -0.6, roof + 0.02, 0));
    for (const x of [-1.4, -0.2]) g.add(at(k.mesh(rbox(0.8, 0.4, 0.8, 0.03, 1), PALETTE.wood2), x, roof + 0.25, 0.1));
  }
  roadExtras(k, g, filled, L, W, roof);
  wheels(k, g, filled, [-1.55, 1.6], W, 0.44);
  g.name = 'van';
  return g;
}

/** The armored truck (B49): a heavy plated body with slit windows and a plough; plates come with it. */
export function armoredTruck(k: BuildKit, filled: FilledSlots, paint = '#4f5a3c'): THREE.Group {
  const g = new THREE.Group();
  const L = 6.0,
    W = 2.3,
    roof = 2.6;
  g.add(at(k.mesh(box(L - 0.2, 0.25, 1.4), PALETTE.steel), 0, 0.55, 0));
  g.add(at(k.mesh(box(L - 1.4, 1.9, W), paint, { roughness: 0.7, metalness: 0.35 }), -0.6, 1.6, 0));
  g.add(at(k.mesh(box(1.2, 1.3, W - 0.04), paint, { roughness: 0.7, metalness: 0.35 }), L / 2 - 0.7, 1.3, 0));
  g.add(at(k.mesh(box(0.06, 0.16, W - 0.5), PALETTE.glass), L / 2 - 1.28, 2.15, 0));
  for (const z of [-W / 2 - 0.01, W / 2 + 0.01]) {
    g.add(at(k.mesh(box(0.5, 0.14, 0.02), PALETTE.glass), L / 2 - 1.6, 2.1, z));
    for (const x of [-2.2, -1.2, -0.2]) g.add(at(k.mesh(box(0.06, 1.5, 0.03), '#3a4230', { metalness: 0.5 }), x, 1.6, z));
  }
  if (filled.has('engine')) g.add(at(k.mesh(box(0.8, 0.5, 1.0), '#5b5f63', { metalness: 0.5 }), L / 2 - 0.6, 1.1, 0));
  if (filled.has('seat')) g.add(at(k.mesh(box(0.5, 0.45, W - 0.5), '#3a332d'), L / 2 - 1.6, 1.45, 0));
  if (filled.has('hold')) g.add(at(k.mesh(box(1.8, 0.1, W - 0.4), PALETTE.steel), -1.0, roof - 0.02, 0));
  roadExtras(k, g, filled, L, W, roof);
  wheels(k, g, filled, [-1.9, -0.8, 1.9], W, 0.5);
  g.name = 'armored-truck';
  return g;
}

/**
 * The trawler (B49, mockup 26): a red steel hull (its bare ribs on the slipway), the wheelhouse, a
 * mast with its boom, the net winch's drum, a salvage hook's davit, crates and the spotlight. Built
 * along +x (bow at +x), at the waterline.
 */
export function trawler(k: BuildKit, filled: FilledSlots, paint = '#a3372c'): THREE.Group {
  const g = new THREE.Group();
  const L = 11,
    W = 3.6;
  if (filled.has('hull')) {
    g.add(at(k.mesh(box(L * 0.82, 0.5, W * 0.8), '#2f2a28'), -0.3, -0.25, 0));
    for (const z of [-1, 1]) g.add(at(k.mesh(box(L * 0.84, 1.3, 0.12), paint, BODY), -0.4, 0.35, z * W * 0.46, 0, z * -0.03));
    g.add(at(k.mesh(box(0.14, 1.3, W * 0.9), paint, BODY), -L * 0.46, 0.35, 0));
    g.add(at(k.mesh(new THREE.ConeGeometry(W * 0.62, 2.0, 4), paint, BODY), L * 0.42, 0.45, 0, 0, Math.PI / 4, -Math.PI / 2));
    g.add(at(k.mesh(box(L * 0.8, 0.08, W * 0.86), PALETTE.woodGrey), -0.5, 0.75, 0));
    g.add(at(k.mesh(box(L * 0.84, 0.1, 0.14), PALETTE.trim), -0.4, 1.0, W * 0.47));
    g.add(at(k.mesh(box(L * 0.84, 0.1, 0.14), PALETTE.trim), -0.4, 1.0, -W * 0.47));
  } else
    for (let i = 0; i < 7; i++)
      g.add(at(k.mesh(new THREE.TorusGeometry(1.6, 0.09, 4, 8, Math.PI), PALETTE.rust), -4 + i * 1.3, 1.6, 0, Math.PI, Math.PI / 2));
  // The keel and the mast are always there (that's the hulk on the slipway).
  g.add(at(k.mesh(box(L * 0.9, 0.25, 0.3), PALETTE.rust), -0.3, -0.45, 0));
  g.add(at(k.mesh(CYL(0.1, 5.2, 8), PALETTE.steel), 1.6, 3.2, 0));
  g.add(at(k.mesh(CYL(0.06, 3.6, 6), PALETTE.steel), 0.2, 3.0, 0, 0, 0, 1.0));
  if (filled.has('cabin')) {
    g.add(at(k.mesh(box(2.4, 1.8, 2.4), PALETTE.trim, BODY), 0.2, 1.7, 0));
    g.add(at(k.mesh(box(2.7, 0.18, 2.7), '#3f7a68'), 0.2, 2.7, 0));
    for (const z of [-1.21, 1.21]) g.add(at(k.mesh(box(1.6, 0.5, 0.02), PALETTE.glass), 0.3, 2.05, z));
    g.add(at(k.mesh(box(0.02, 0.5, 1.8), PALETTE.glass), 1.41, 2.05, 0));
    g.add(at(k.mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 12), PALETTE.orange), 0.2, 1.6, 1.24));
  }
  if (filled.has('engine')) g.add(at(k.mesh(CYL(0.22, 1.3, 10), '#2b2f33'), -1.3, 2.2, 0.6));
  if (filled.has('tank')) g.add(at(k.mesh(CYL(0.4, 1.4, 10), PALETTE.steel), -2.0, 1.2, -1.1, 0, 0, Math.PI / 2));
  if (filled.has('winch')) {
    g.add(at(k.mesh(CYL(0.4, 1.4, 12), '#5b5f63', { metalness: 0.5 }), -3.2, 1.25, 0, 0, Math.PI / 2));
    g.add(at(k.mesh(box(1.4, 0.3, 1.8), '#556b4a'), -3.2, 0.95, 0));
  }
  if (filled.has('crates'))
    for (const [x, z] of [
      [2.4, -0.7],
      [2.4, 0.7],
      [3.2, 0],
    ] as const)
      g.add(at(k.mesh(rbox(0.75, 0.55, 0.75, 0.03, 1), PALETTE.orange), x, 1.1, z));
  if (filled.has('spotlight')) g.add(at(k.mesh(CYL(0.18, 0.24, 10), '#d8d4c0', { emissive: '#4a4630' }), 0.9, 2.95, 0, 0, 0, Math.PI / 2));
  boatUpgrades(k, g, filled, L, W, 1.0);
  g.name = 'trawler';
  return g;
}

/**
 * A boat's upgrades (B49): a sail on a mast amidships, hull plating along both sides at the waterline,
 * and a salvage hook's davit at the stern. `L`, `W` are the hull's length and width; `deck` its height.
 */
export function boatUpgrades(k: BuildKit, g: THREE.Group, filled: FilledSlots, L: number, W: number, deck: number): void {
  if (filled.has('sail')) {
    g.add(at(k.mesh(CYL(0.05, L * 0.75, 6), PALETTE.wood), L * 0.1, deck + L * 0.37, 0));
    const sail = new THREE.BufferGeometry();
    const h = L * 0.65;
    sail.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([L * 0.12, deck + 0.3, 0, L * 0.12, deck + 0.3 + h, 0, -L * 0.3, deck + 0.35, 0], 3),
    );
    sail.computeVertexNormals();
    g.add(k.mesh(sail, '#e9e2cc', { doubleSide: true }));
  }
  if (filled.has('plating'))
    for (const z of [-1, 1])
      g.add(at(k.mesh(box(L * 0.7, 0.3, 0.05), '#5a6066', { metalness: 0.5 }), -L * 0.05, deck * 0.25, z * (W / 2 + 0.03)));
  if (filled.has('hook')) {
    g.add(at(k.mesh(box(0.1, deck + 1.2, 0.1), PALETTE.steel), -L * 0.42, (deck + 1.2) / 2, W * 0.3));
    g.add(at(k.mesh(box(1.0, 0.08, 0.08), PALETTE.steel), -L * 0.42 - 0.4, deck + 1.2, W * 0.3));
    g.add(at(k.mesh(new THREE.TorusGeometry(0.12, 0.03, 4, 8, Math.PI * 1.4), PALETTE.steel), -L * 0.42 - 0.85, deck + 0.85, W * 0.3));
  }
}

/** Decals (B49): a stripe, flames, a number roundel or a skull, on both sides of a body `L` long, at height `y`. */
export function decal(k: BuildKit, g: THREE.Group, id: string, L: number, W: number, y: number): void {
  if (id === 'none' || !id) return;
  for (const z of [-1, 1]) {
    const side = z * (W / 2 + 0.035);
    if (id === 'stripe') g.add(at(k.mesh(box(L * 0.85, 0.14, 0.02), '#f1ede0'), 0, y, side));
    else if (id === 'flames')
      for (let i = 0; i < 4; i++)
        g.add(
          at(k.mesh(new THREE.ConeGeometry(0.16, 0.7, 3), i % 2 ? '#e8761c' : '#f4c430'), L * 0.3 - i * 0.32, y, side, 0, 0, Math.PI / 2),
        );
    else if (id === 'number') g.add(at(k.mesh(CYL(0.32, 0.02, 16), '#f1ede0'), 0, y, side, 0, Math.PI / 2));
    else if (id === 'skull') {
      g.add(at(k.mesh(CYL(0.26, 0.02, 12), '#f1ede0'), 0, y + 0.06, side, 0, Math.PI / 2));
      g.add(at(k.mesh(box(0.26, 0.14, 0.02), '#f1ede0'), 0, y - 0.18, side));
    }
  }
}
