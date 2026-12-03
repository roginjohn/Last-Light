import * as THREE from 'three';
import { at, box, type BuildKit } from '../kit';
import { PALETTE } from '../palette';

/**
 * Rekindle the Grid's props (B46, mockup 29): what a lit zone gives (a chest freezer, a battery
 * charger, a tank pump) and the downed line pole at each fault. They load with the grid's chunk.
 * Each has a small status lamp at `userData.led` (local position) that the render lights.
 */

/** A shop's chest freezer pushed out front: white, with a lid seam and a handle. */
export function freezer(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(1.5, 0.82, 0.78), '#E6E8E4', { roughness: 0.35 }), 0, 0.45, 0));
  g.add(at(k.mesh(box(1.52, 0.08, 0.8), '#C9CCC6'), 0, 0.9, 0));
  g.add(at(k.mesh(box(0.5, 0.05, 0.05), PALETTE.steel, { metalness: 0.6 }), 0, 0.82, 0.41));
  g.add(at(k.mesh(box(1.4, 0.06, 0.7), '#4a4d50'), 0, 0.04, 0));
  g.userData.led = new THREE.Vector3(0.6, 0.7, 0.4);
  g.name = 'grid-freezer';
  return g;
}

/** A battery charger on a post: a grey cabinet, a cable to the ground, a rack of cells. */
export function charger(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.12, 1.6, 0.12), PALETTE.steel, { metalness: 0.5 }), 0, 0.8, 0));
  g.add(at(k.mesh(box(0.6, 0.7, 0.32), '#7E868A', { metalness: 0.3, roughness: 0.55 }), 0, 1.25, 0.2));
  g.add(at(k.mesh(box(0.44, 0.12, 0.02), '#22272a'), 0, 1.38, 0.37));
  for (const dx of [-0.15, 0, 0.15]) g.add(at(k.mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), '#3d6b4a'), dx, 1.06, 0.38));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4), '#1d1f21', { castShadow: false }), 0.22, 0.45, 0.2, 0, 0, 0.12));
  g.userData.led = new THREE.Vector3(0.22, 1.5, 0.37);
  g.name = 'grid-charger';
  return g;
}

/** An electric pump on a fuel tank (B46): the tank on its cradle, the pump box, a hose on a hook. */
export function tankPump(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  const tank = k.mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.0, 12), '#B5462E', { roughness: 0.6 });
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0, 0.85, -0.3);
  g.add(tank);
  for (const dx of [-0.7, 0.7]) g.add(at(k.mesh(box(0.12, 0.4, 0.9), PALETTE.steel), dx, 0.2, -0.3));
  g.add(at(k.mesh(box(0.55, 1.2, 0.4), '#D9D4C7'), 0.3, 0.6, 0.45));
  g.add(at(k.mesh(box(0.4, 0.28, 0.03), PALETTE.glass), 0.3, 0.95, 0.66));
  g.add(at(k.mesh(new THREE.TorusGeometry(0.16, 0.03, 5, 12), '#1d1f21'), -0.05, 0.7, 0.55, Math.PI / 2));
  g.userData.led = new THREE.Vector3(0.48, 1.12, 0.66);
  g.name = 'grid-pump';
  return g;
}

/** A downed line at a fault: a snapped pole leaning on its stump, its wire looped on the ground. */
export function downedPole(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.15, 0.17, 1.2, 6), PALETTE.pole), 0, 0.6, 0));
  const pole = k.mesh(new THREE.CylinderGeometry(0.11, 0.15, 6.2, 6), PALETTE.pole);
  pole.position.set(0, 1.25, 2.9);
  pole.rotation.x = Math.PI / 2 - 0.22;
  g.add(pole);
  g.add(at(k.mesh(box(2.0, 0.12, 0.12), PALETTE.pole), 0, 1.75, 5.6, 0, 1.35));
  const coil = k.mesh(new THREE.TorusGeometry(0.7, 0.025, 4, 18), '#1d1f21', { castShadow: false });
  coil.rotation.x = Math.PI / 2;
  coil.position.set(0.9, 0.04, 1.2);
  g.add(coil);
  g.userData.led = new THREE.Vector3(0, 1.25, 0);
  g.name = 'grid-downed-pole';
  return g;
}
