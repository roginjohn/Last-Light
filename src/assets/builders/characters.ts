import * as THREE from 'three';
import { at, box, rbox, type BuildKit, type MeshOptions } from '../kit';
import { PALETTE } from '../palette';
import { crowbar } from './items';

export type CharacterKind = 'rook' | 'survivor' | 'walker' | 'runner' | 'brute' | 'drowned';

export interface CharacterOptions {
  /** Walk-cycle phase and stride for a static pose (real animation arrives in B07). */
  phase?: number;
  stride?: number;
  /** Rook holding the crowbar raised. */
  swing?: boolean;
  shirt?: string;
  /** Rook only: build with the crowbar in the weapon hand (default true). Set false to attach items yourself. */
  weapon?: boolean;
  /**
   * "hero" (default): rounded parts and face details, about 2k triangles.
   * "crowd": plain boxes, no face details, about 200 triangles, for the instanced crowd (B05).
   */
  lod?: 'hero' | 'crowd';
}

type Pair = [THREE.Group, THREE.Group];

/**
 * Named joints so animation can pose the rig without searching the hierarchy.
 * Index 0 of each pair is the character's right side (−x when facing +z).
 */
export interface CharacterRig {
  root: THREE.Group;
  /** Hips: everything hangs from here (bob and sway). */
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legs: Pair;
  /** Knees. */
  shins: Pair;
  arms: Pair;
  forearms: Pair;
}

/** Named attachment points for held items (B07). The weapon hand is the +x (L) forearm. */
export type Socket = 'weaponHand' | 'offHand';

/** Attaches an item (built with its grip offset, e.g. `crowbar()`) to a socket; returns it. */
export function attachItem<T extends THREE.Object3D>(rig: CharacterRig, socket: Socket, item: T): T {
  (socket === 'weaponHand' ? rig.forearms[1] : rig.forearms[0]).add(item);
  return item;
}

/** Joint order shared by clips, the crowd bake and the crowd shader. */
export const JOINT_NAMES = ['body', 'torso', 'head', 'legR', 'shinR', 'legL', 'shinL', 'armR', 'foreR', 'armL', 'foreL'] as const;
export type JointName = (typeof JOINT_NAMES)[number];

/** The rig's joints in JOINT_NAMES order. */
export function rigJoints(r: CharacterRig): THREE.Group[] {
  return [r.body, r.torso, r.head, r.legs[0], r.shins[0], r.legs[1], r.shins[1], r.arms[0], r.forearms[0], r.arms[1], r.forearms[1]];
}

const ZOMBIE_LEAN: Partial<Record<CharacterKind, number>> = { walker: 0.22, runner: 0.38, brute: 0.12 };

interface Look {
  kind: CharacterKind;
  zombie: boolean;
  /** Body scale (brutes are bigger). */
  s: number;
  skin: string;
  shirt: string;
  pants: string;
  lean: number;
  phase: number;
  stride: number;
  ch: MeshOptions;
  o: CharacterOptions;
  crowd: boolean;
  /** Rounded box for heroes, plain box for crowds. */
  rb: (w: number, h: number, d: number, r: number, segments?: number) => THREE.BufferGeometry;
}

/** Colors and pose. The Rng call order is fixed: changing it changes every seeded scene. */
function resolveLook(k: BuildKit, kind: CharacterKind, o: CharacterOptions): Look {
  const zombie = kind === 'walker' || kind === 'runner' || kind === 'brute' || kind === 'drowned';
  // The Drowned (B33) are waterlogged: grey-blue skin.
  const skin =
    kind === 'drowned' ? k.pick(['#8FA3A0', '#8597A0', '#97AAA3']) : zombie ? k.pick([PALETTE.zskin, '#A3B08A', '#93A27E']) : PALETTE.skin;
  const shirt =
    o.shirt ??
    {
      rook: PALETTE.jacket,
      survivor: '#7C6A55',
      walker: k.pick(['#6E5F78', '#5D6E80', '#7A6A55', '#6A5A4E']),
      runner: k.pick(['#4F6478', '#5E6A52']),
      brute: '#7E3D35',
      drowned: k.pick(['#45585E', '#3E4F4A']),
    }[kind];
  const pants = kind === 'rook' ? PALETTE.pants : k.pick(['#3E3F48', '#4A4438', '#3B4552']);
  const phase = o.phase ?? k.rr(0, Math.PI * 2);
  const stride = o.stride ?? (zombie ? 0.35 : 0.25);
  return {
    kind,
    zombie,
    s: kind === 'brute' ? 1.32 : 1,
    skin,
    shirt,
    pants,
    lean: ZOMBIE_LEAN[kind] ?? 0,
    phase,
    stride,
    ch: { role: 'char' },
    o,
    crowd: o.lod === 'crowd',
    rb: o.lod === 'crowd' ? (w, h, d) => box(w, h, d) : rbox,
  };
}

/**
 * Segmented low-poly character in the mockup-16 style (smooth-shaded, ~7 heads tall).
 * Faces +z. The root's `userData.character` holds the kind.
 */
export function character(k: BuildKit, kind: CharacterKind, o: CharacterOptions = {}): CharacterRig {
  const L = resolveLook(k, kind, o);
  const root = new THREE.Group(),
    body = new THREE.Group();
  root.add(body);
  const { legs, shins } = buildLegs(k, L, body);
  const torso = buildTorso(k, L, body);
  const head = buildHead(k, L, torso);
  const { arms, forearms } = buildArms(k, L, torso);

  root.userData.character = kind;
  root.traverse((m) => {
    if (m instanceof THREE.Mesh) m.castShadow = m.receiveShadow = true;
  });
  return { root, body, torso, head, legs, shins, arms, forearms };
}

const KNEE = 0.45;

function buildLegs(k: BuildKit, { s, pants, phase, stride, ch, rb }: Look, body: THREE.Group): Pick<CharacterRig, 'legs' | 'shins'> {
  const legs: THREE.Group[] = [],
    shins: THREE.Group[] = [];
  [-1, 1].forEach((sd, i) => {
    const leg = at(new THREE.Group(), 0.11 * sd * s, 0.95 * s, 0);
    leg.add(at(k.mesh(rb(0.17 * s, 0.48 * s, 0.19 * s, 0.03), pants, ch), 0, -0.24 * s, 0));
    const shin = at(new THREE.Group(), 0, -KNEE * s, 0);
    leg.add(shin);
    shin.add(at(k.mesh(rb(0.15 * s, 0.45 * s, 0.17 * s, 0.03), pants, ch), 0, (KNEE - 0.66) * s, 0.01));
    shin.add(at(k.mesh(rb(0.17 * s, 0.12 * s, 0.28 * s, 0.03), PALETTE.boots, ch), 0, (KNEE - 0.9) * s, 0.05 * s));
    leg.rotation.x = Math.sin(phase + i * Math.PI) * stride;
    body.add(leg);
    legs.push(leg);
    shins.push(shin);
  });
  return { legs: legs as Pair, shins: shins as Pair };
}

function buildTorso(k: BuildKit, { kind, zombie, s, shirt, pants, lean, ch, rb, crowd }: Look, body: THREE.Group): THREE.Group {
  const torso = at(new THREE.Group(), 0, 0.98 * s, 0, 0, lean);
  body.add(torso);
  torso.add(at(k.mesh(rb(0.46 * s, 0.6 * s, 0.26 * s, 0.05), shirt, ch), 0, 0.33 * s, 0));
  torso.add(at(k.mesh(rb(0.44 * s, 0.12 * s, 0.24 * s, 0.03), pants, ch), 0, 0.02 * s, 0));
  if (kind === 'rook') addRookGear(k, torso, ch);
  if (zombie && !crowd && k.rr(0, 1) > 0.4)
    torso.add(at(k.mesh(box(0.2, 0.18, 0.02), '#4A3B32', ch), k.rr(-0.1, 0.1), k.rr(0.2, 0.5), 0.135));
  return torso;
}

function buildHead(k: BuildKit, L: Look, torso: THREE.Group): THREE.Group {
  const { kind, zombie, s, skin, ch, rb } = L;
  const head = at(new THREE.Group(), 0, 0.68 * s, zombie ? 0.06 : 0, 0, zombie ? -0.15 : 0, zombie ? k.rr(-0.25, 0.25) : 0);
  torso.add(head);
  if (!L.crowd) head.add(at(k.mesh(rb(0.08, 0.1, 0.08, 0.02), skin, ch), 0, 0.03, 0)); // neck: hidden at crowd distance
  head.add(at(k.mesh(rb(0.24 * s, 0.28 * s, 0.26 * s, 0.05, 2), skin, ch), 0, 0.2 * s, 0));
  if (!L.crowd) addFace(k, L, head);
  if (kind === 'rook') {
    head.add(at(k.mesh(new THREE.CylinderGeometry(0.135, 0.14, 0.12, 10, 1), PALETTE.cap, ch), 0, 0.37, 0));
    head.add(at(k.mesh(box(0.22, 0.03, 0.14), '#4C6A3A', ch), 0, 0.32, 0.17));
  } else
    head.add(
      at(k.mesh(rb(0.25 * s, 0.08 * s, 0.27 * s, 0.03), k.pick(['#3B2F27', '#5A4636', '#2D2826', '#6E6A60']), ch), 0, 0.33 * s, -0.01),
    );
  return head;
}

/** Eyes, nose and mouth: too small to read at crowd distance, so crowds skip them. */
function addFace(k: BuildKit, { zombie, s, ch }: Look, head: THREE.Group): void {
  const eye = zombie ? '#D9DCC4' : '#2B2622';
  for (const sd of [-1, 1]) head.add(at(k.mesh(box(0.04, zombie ? 0.03 : 0.04, 0.02), eye, ch), 0.055 * sd * s, 0.24 * s, 0.13 * s));
  head.add(at(k.mesh(box(0.04, 0.06, 0.04), zombie ? PALETTE.zskinD : '#D49F7A', ch), 0, 0.19 * s, 0.14 * s));
  if (zombie) head.add(at(k.mesh(box(0.08, 0.03, 0.02), '#2E2422', ch), 0, 0.11 * s, 0.13 * s));
}

function armPose(k: BuildKit, { zombie, lean, phase, stride, o }: Look, arm: THREE.Group, fore: THREE.Group, sd: number, i: number): void {
  const swinging = o.swing === true && i === 1;
  if (zombie) arm.rotation.set(-1.2 + k.rr(-0.15, 0.2) + lean * 0.5, 0, sd * 0.08);
  else if (swinging) arm.rotation.set(-2.2, 0, 0.3);
  else arm.rotation.set(Math.sin(phase + i * Math.PI + Math.PI) * stride * 0.8, 0, sd * 0.06);
  fore.rotation.x = zombie ? -0.15 : swinging ? -0.4 : -0.25;
}

function buildArms(k: BuildKit, L: Look, torso: THREE.Group): Pick<CharacterRig, 'arms' | 'forearms'> {
  const { kind, zombie, s, skin, shirt, ch, o, rb } = L;
  const arms: THREE.Group[] = [],
    forearms: THREE.Group[] = [];
  [-1, 1].forEach((sd, i) => {
    const arm = at(new THREE.Group(), 0.28 * sd * s, 0.58 * s, 0);
    const bare = zombie && k.rr(0, 1) > 0.6;
    arm.add(at(k.mesh(rb(0.13 * s, 0.32 * s, 0.14 * s, 0.03), bare ? skin : shirt, ch), 0, -0.15 * s, 0));
    const fore = at(new THREE.Group(), 0, -0.3 * s, 0);
    arm.add(fore);
    fore.add(at(k.mesh(rb(0.12 * s, 0.3 * s, 0.13 * s, 0.03), zombie ? skin : shirt, ch), 0, -0.14 * s, 0));
    fore.add(at(k.mesh(rb(0.1 * s, 0.11 * s, 0.11 * s, 0.03), skin, ch), 0, -0.33 * s, 0));
    armPose(k, L, arm, fore, sd, i);
    if (kind === 'rook' && i === 1 && o.weapon !== false) fore.add(crowbar(k, o.swing === true));
    torso.add(arm);
    arms.push(arm);
    forearms.push(fore);
  });
  return { arms: arms as Pair, forearms: forearms as Pair };
}

function addRookGear(k: BuildKit, torso: THREE.Group, ch: MeshOptions): void {
  torso.add(at(k.mesh(rbox(0.5, 0.12, 0.3, 0.04), PALETTE.orange, ch), 0, 0.6, 0.01)); // scarf
  torso.add(at(k.mesh(rbox(0.1, 0.32, 0.04, 0.02), '#D9681A', ch), 0.1, 0.42, 0.15, 0, 0, 0.15));
  torso.add(at(k.mesh(rbox(0.36, 0.48, 0.2, 0.05), PALETTE.pack, ch), 0, 0.36, -0.22)); // backpack
  torso.add(at(k.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8).rotateZ(Math.PI / 2), '#6B6B4E', ch), 0, 0.66, -0.24)); // bedroll
  torso.add(at(k.mesh(box(0.47, 0.06, 0.27), '#3B3127', ch), 0, 0.08, 0)); // belt
  for (const sd of [-1, 1]) torso.add(at(k.mesh(box(0.12, 0.12, 0.03), PALETTE.jacketD, ch), 0.12 * sd, 0.22, 0.14));
}
