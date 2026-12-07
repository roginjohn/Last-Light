import * as THREE from 'three';
import type { Grip } from '../../sim/player/held';
import { at, box, type BuildKit, type MatOptions } from '../kit';
import { PALETTE } from '../palette';
import { rangedModel } from './arsenal';
import { crowbar } from './items';

/**
 * What Rook holds (B63): every weapon and tool he can have in his hand, each under 150 triangles.
 * They load in a chunk after startup (the crowbar, his first weapon, stays in startup). Melee things
 * are built like the crowbar (the grip end at the top, the head toward −y) and carried the same way;
 * ranged weapons, the spear and the flashlight point forward from the fist.
 */

const steel: MatOptions = { role: 'char', metalness: 0.7, roughness: 0.4 };
const wood: MatOptions = { role: 'char' };
const cyl = (r0: number, r1: number, h: number, n = 6) => new THREE.CylinderGeometry(r0, r1, h, n);

/** One-handed carry, as the crowbar: hanging from the fist, the head down and forward. */
function carried(g: THREE.Group, grip: Grip): THREE.Group {
  return at(g, 0, -0.36, 0.05, 0, Math.PI / 2 + (grip === 'heavy' ? 0.7 : 0.9));
}
/** Pointing forward from the fist along the forearm (the spear, the flashlight). */
function forward(g: THREE.Group): THREE.Group {
  return at(g, 0, -0.32, 0.06, 0, -Math.PI / 2);
}

function bat(k: BuildKit, spiked: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.02, 0.022, 0.3), '#3a2a1c', wood), 0, 0, 0)); // the taped handle
  g.add(at(k.mesh(cyl(0.024, 0.042, 0.55), PALETTE.wood2, wood), 0, -0.42, 0));
  if (spiked)
    for (const [y, r] of [
      [-0.5, 0],
      [-0.58, 1.6],
      [-0.64, 3.2],
      [-0.55, 4.7],
    ] as const)
      g.add(at(k.mesh(box(0.1, 0.008, 0.008), '#9aa0a4', steel), 0, y, 0, r));
  return g;
}

function machete(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.035, 0.16, 0.03), '#1f1f1f', wood), 0, 0.02, 0));
  g.add(at(k.mesh(box(0.008, 0.55, 0.06), '#b8bec2', steel), 0, -0.33, 0.01));
  return g;
}

function axe(k: BuildKit, pick: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.02, 0.024, 0.85), pick ? PALETTE.wood2 : '#c8352a', wood), 0, -0.3, 0));
  if (pick) g.add(at(k.mesh(box(0.04, 0.05, 0.5), '#5d6166', steel), 0, -0.68, 0));
  else g.add(at(k.mesh(box(0.012, 0.14, 0.18), '#9aa0a4', steel), 0, -0.66, 0.08));
  return g;
}

function wrench(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(box(0.025, 0.34, 0.012), '#8a9196', steel), 0, -0.12, 0));
  g.add(at(k.mesh(box(0.07, 0.05, 0.014), '#8a9196', steel), 0, -0.31, 0));
  g.add(at(k.mesh(box(0.02, 0.05, 0.014), '#8a9196', steel), 0.025, -0.35, 0));
  return g;
}

/** The watering can hangs below the fist by its handle. */
function wateringCan(k: BuildKit, full: boolean): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.09, 0.1, 0.22, 8), '#4f7a4a'), 0, -0.2, 0));
  g.add(at(k.mesh(box(0.02, 0.09, 0.14), '#3d5f39'), 0, -0.04, 0));
  g.add(at(k.mesh(cyl(0.012, 0.02, 0.26), '#4f7a4a'), 0, -0.16, 0.17, 0, 0.9));
  if (full) g.add(at(k.mesh(cyl(0.08, 0.08, 0.01, 8), '#4d7fa6'), 0, -0.095, 0));
  return at(g, 0, -0.36, 0.02);
}

/** The rod's tilt in the hand (radians about the forearm's x axis), as B27's. */
const ROD_TILT = 1.2;
/** How far the rod's tip is from the fist, along the rod (where the line starts). */
const ROD_LENGTH = 1.9;

/** A rod along +y from the fist, tilted out over the water; the better rods are darker and slimmer. */
function rod(k: BuildKit, id: string): THREE.Group {
  const g = id === 'improvised-rod' ? fishingRod(k) : new THREE.Group();
  g.userData.rodLength = ROD_LENGTH; // where the line starts, along the rod
  if (id === 'improvised-rod') return at(g, 0, 0, 0, 0, ROD_TILT);
  const color = id === 'carbon-rod' ? '#1d1f21' : '#c9a227';
  g.add(at(k.mesh(cyl(0.008, 0.02, 1.9), color, wood), 0, 0.95, 0));
  g.add(at(k.mesh(cyl(0.035, 0.035, 0.05, 8), '#5d6166', steel), 0.035, 0.3, 0, 0, 0, Math.PI / 2));
  g.name = 'fishing-rod';
  return at(g, 0, 0, 0, 0, ROD_TILT);
}

function spear(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.015, 0.015, 1.6), PALETTE.wood2, wood), 0, 0, 0.35, 0, Math.PI / 2));
  for (const x of [-0.03, 0, 0.03]) g.add(at(k.mesh(cyl(0.004, 0.006, 0.16, 4), '#9aa0a4', steel), x, 0, 1.22, 0, Math.PI / 2));
  return forward(g);
}

function flashlight(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(cyl(0.02, 0.02, 0.18, 8), '#26292b', steel), 0, 0, 0.04, 0, Math.PI / 2));
  g.add(at(k.mesh(cyl(0.03, 0.022, 0.05, 8), '#26292b', steel), 0, 0, 0.15, 0, Math.PI / 2));
  g.add(at(k.mesh(cyl(0.026, 0.026, 0.005, 8), '#fff6d6', { emissive: '#fff1c2', emissiveIntensity: 1.5 }), 0, 0, 0.178, 0, Math.PI / 2));
  return forward(g);
}

/** An improvised fishing rod (B27): a planed shaft with wire guides and a reel; held in the weapon hand. */
function fishingRod(k: BuildKit): THREE.Group {
  const g = new THREE.Group();
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.012, 0.025, 1.9, 6), PALETTE.wood2), 0, 0.95, 0));
  g.add(at(k.mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8), PALETTE.steel), 0.04, 0.32, 0, 0, 0, Math.PI / 2));
  g.name = 'fishing-rod';
  return g;
}

const BUILDERS: Record<string, (k: BuildKit, id: string) => THREE.Group> = {
  crowbar: (k) => crowbar(k),
  'baseball-bat': (k) => bat(k, false),
  'spiked-bat': (k) => bat(k, true),
  machete,
  'fire-axe': (k) => axe(k, false),
  pickaxe: (k) => axe(k, true),
  wrench,
  'watering-can': (k) => wateringCan(k, false),
  'watering-can-full': (k) => wateringCan(k, true),
  'improvised-rod': rod,
  'fiberglass-rod': rod,
  'carbon-rod': rod,
  'fish-spear': spear,
  flashlight,
};
const MELEE_BUILT = new Set(['baseball-bat', 'spiked-bat', 'machete', 'fire-axe', 'pickaxe', 'wrench']);
const RANGED = new Set(['slingshot', 'bow', 'crossbow', 'pistol', 'shotgun', 'rifle']);

/** The model of an item in Rook's hand, its grip offset included, or null if there's none for it. */
export function heldModel(k: BuildKit, id: string, grip: Grip): THREE.Object3D | null {
  if (RANGED.has(id)) return rangedModel(k, id);
  const build = BUILDERS[id];
  if (!build) return null;
  const g = build(k, id);
  g.name ||= `held:${id}`;
  return MELEE_BUILT.has(id) ? carried(g, grip) : g;
}
