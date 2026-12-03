import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * A lightning rod (B44): a tall copper spike on a guyed steel mast, its earth cable down to a stake.
 * It loads with the hazards chunk after startup (`addPieceModels`).
 */
export function lightningRod(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.4, 0.12, 0.4), PALETTE.concreteD), 0, 0.06, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.07, 4.2, 6), PALETTE.steel), 0, 2.2, 0));
  g.add(at(k.mesh(new THREE.ConeGeometry(0.06, 0.7, 6), '#b8733a', { metalness: 0.6, roughness: 0.35 }), 0, 4.65, 0));
  g.add(at(k.mesh(new THREE.TorusGeometry(0.12, 0.02, 4, 10), '#b8733a'), 0, 4.2, 0, 0, Math.PI / 2));
  // Guy wires and the earth cable.
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const wire = k.mesh(new THREE.CylinderGeometry(0.008, 0.008, 3.2, 3), '#2d2f31', { castShadow: false });
    wire.position.set(Math.cos(a) * 0.65, 1.5, Math.sin(a) * 0.65);
    wire.rotation.set(Math.sin(a) * 0.42, 0, -Math.cos(a) * 0.42);
    g.add(wire);
  }
  g.add(at(k.mesh(box(0.05, 0.25, 0.05), '#b8733a'), 0.55, 0.12, 0.3));
  g.name = 'lightning-rod';
  return g;
}
