import * as THREE from 'three';
import { PALETTE } from '../palette';
import { at, box, rbox, type BuildKit } from '../kit';

/**
 * Power pieces, lights and traps (B23), centred on the origin along x like a wall segment (2 m long),
 * `depth` deep, so the base renderer places them from the sim's box like stations.
 */

/** A generator: a yellow frame around the engine block, a fuel tank on top, an exhaust and a jerrycan beside it. */
export function generator(k: BuildKit, depth = 1.2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.75;
  g.add(at(k.mesh(rbox(1.2, 0.7, d, 0.05, 1), PALETTE.steel, { metalness: 0.3, roughness: 0.6 }), -0.2, 0.42, 0));
  for (const x of [-0.82, 0.42])
    for (const z of [-d / 2, d / 2]) g.add(at(k.mesh(box(0.07, 0.85, 0.07), '#D9A441', { roughness: 0.5 }), x, 0.43, z));
  for (const y of [0.06, 0.85]) g.add(at(k.mesh(box(1.32, 0.06, d + 0.07), '#D9A441', { roughness: 0.5 }), -0.2, y, 0));
  g.add(at(k.mesh(rbox(0.7, 0.18, d * 0.7, 0.06, 1), '#B7342A', { roughness: 0.5 }), -0.3, 0.97, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), PALETTE.steel, { metalness: 0.4 }), 0.3, 1.05, -d / 4));
  g.add(at(k.mesh(rbox(0.3, 0.42, 0.18, 0.04, 1), '#B7342A', { roughness: 0.5 }), 0.75, 0.21, 0.1, 0.3));
  g.name = 'generator';
  return g;
}

/** A solar panel: a tilted dark-blue panel on a frame. */
export function solarPanel(k: BuildKit, depth = 1.2): THREE.Group {
  const g = new THREE.Group();
  const d = depth * 0.85;
  const panel = new THREE.Group();
  panel.add(k.mesh(box(1.8, 0.05, d), '#263C55', { roughness: 0.25, metalness: 0.4 }));
  for (let x = -0.6; x <= 0.61; x += 0.6) panel.add(at(k.mesh(box(0.02, 0.06, d), '#9AA6B2', { metalness: 0.5 }), x, 0.01, 0));
  g.add(at(panel, 0, 0.95, 0, 0, -0.5));
  for (const x of [-0.8, 0.8]) {
    g.add(at(k.mesh(box(0.06, 1.15, 0.06), PALETTE.steel, { metalness: 0.4 }), x, 0.58, -d / 3));
    g.add(at(k.mesh(box(0.06, 0.75, 0.06), PALETTE.steel, { metalness: 0.4 }), x, 0.38, d / 3));
  }
  g.name = 'solar-panel';
  return g;
}

/** A battery bank: three car batteries on a pallet, joined by cables. */
export function batteryBank(k: BuildKit, depth = 0.8): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.6, 0.12, depth * 0.9), PALETTE.wood2), 0, 0.06, 0));
  for (const x of [-0.5, 0, 0.5]) {
    g.add(at(k.mesh(rbox(0.42, 0.34, 0.3, 0.03, 1), '#2B2E30', { roughness: 0.5 }), x, 0.3, 0));
    g.add(at(k.mesh(box(0.06, 0.05, 0.06), '#B7342A'), x - 0.12, 0.49, 0));
    g.add(at(k.mesh(box(0.06, 0.05, 0.06), '#3E4245'), x + 0.12, 0.49, 0));
  }
  g.add(at(k.mesh(box(1.2, 0.03, 0.03), PALETTE.wire), 0, 0.5, 0.08));
  g.name = 'battery-bank';
  return g;
}

/** Where a floodlight's lamp sits above its base (the renderer hangs its spot light here). */
export const FLOODLIGHT_HEIGHT = 5.2;

/** A floodlight: a pole with a cross-arm and two lamps, on a weighted base. */
export function floodlight(k: BuildKit, depth = 0.6): THREE.Group {
  const g = new THREE.Group();
  const h = FLOODLIGHT_HEIGHT;
  g.add(at(k.mesh(box(0.7, 0.18, depth), PALETTE.steel), 0, 0.09, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.07, 0.09, h, 8), PALETTE.pole), 0, h / 2, 0));
  g.add(at(k.mesh(box(0.9, 0.07, 0.07), PALETTE.steel), 0, h - 0.1, 0));
  for (const x of [-0.35, 0.35]) {
    g.add(at(k.mesh(box(0.3, 0.2, 0.22), PALETTE.steel, { metalness: 0.4 }), x, h - 0.25, 0.05, 0, 0.6));
    g.add(at(k.mesh(box(0.24, 0.02, 0.16), '#FFF4C8', { emissive: '#FFE9A0', emissiveIntensity: 0.6 }), x, h - 0.36, 0.1, 0, 0.6));
  }
  g.name = 'floodlight';
  return g;
}

/** A spike strip: a plank studded with rows of nails, points up. */
export function spikeStrip(k: BuildKit, depth = 0.8): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.9, 0.06, depth * 0.7), PALETTE.woodGrey, { castShadow: false }), 0, 0.03, 0));
  const spike = new THREE.ConeGeometry(0.03, 0.22, 4).translate(0, 0.11, 0);
  for (let x = -0.85; x <= 0.86; x += 0.17)
    for (const z of [-depth * 0.2, 0, depth * 0.2])
      g.add(
        at(k.mesh(spike.clone(), PALETTE.steel, { metalness: 0.5, castShadow: false }), x + k.rr(-0.03, 0.03), 0.06, z, 0, k.rr(-0.2, 0.2)),
      );
  spike.dispose();
  g.name = 'spike-strip';
  return g;
}

/** Barbed wire: coils on low crossed stakes. */
export function barbedWire(k: BuildKit, depth = 1): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.85, 0, 0.85])
    for (const s of [-1, 1]) g.add(at(k.mesh(box(0.05, 0.7, 0.05), PALETTE.woodD), x, 0.3, 0, 0, 0, s * 0.45));
  for (let i = 0; i < 3; i++) {
    const coil = new THREE.TorusGeometry(0.28, 0.012, 4, 14);
    for (let x = -0.8; x <= 0.81; x += 0.2)
      g.add(
        at(
          k.mesh(coil.clone(), PALETTE.wire, { metalness: 0.4 }),
          x,
          0.3 + i * 0.02,
          (i - 1) * depth * 0.18,
          Math.PI / 2 + k.rr(-0.2, 0.2),
        ),
      );
    coil.dispose();
  }
  g.name = 'barbed-wire';
  return g;
}

/** A tripwire: two stakes with a taut wire between them and a bell hung on one. */
export function tripwire(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.95, 0.95]) g.add(at(k.mesh(box(0.06, 0.4, 0.06), PALETTE.woodD), x, 0.2, 0));
  g.add(at(k.mesh(box(1.9, 0.012, 0.012), '#C9B26A', { metalness: 0.3, castShadow: false }), 0, 0.25, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.03, 0.08, 0.1, 8), '#B08A3A', { metalness: 0.5 }), -0.95, 0.36, 0.06));
  g.name = 'tripwire';
  return g;
}
