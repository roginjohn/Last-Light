import * as THREE from 'three';
import { attachItem, BuildKit, character, crowbar, type CharacterRig } from '../../assets';
import type { Clip } from '../../assets/clips/clip';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import type { Content } from '../../content';
import { PlayerState, type PlayerHandle } from '../../sim/player';
import { heldItem, type Held } from '../../sim/player/held';
import { getScavenge } from '../../sim/scavenge';
import type { Simulation } from '../../sim/simulation';
import { Animator } from '../anim/animator';
import { applyPose, captureRest, type RestPose } from '../anim/pose';
import type { VisualUpdate } from '../bridge';
import { skinRig } from '../skinnedRig';

const kit = new BuildKit('player-visuals');

interface RookAnim {
  rig: CharacterRig;
  rest: RestPose;
  animator: Animator;
  time: number;
  state: number;
  speed: number;
  rot: number;
  swingId: number;
  /** The groups in his weapon hand and other hand that held items hang from, and the startup crowbar. */
  grip: THREE.Object3D;
  offGrip: THREE.Object3D;
  crowbar: THREE.Object3D;
  /** His hands (B63), once their chunk has loaded. */
  hands: HeldHands | null;
  /** Whether the pry clip is playing for a search (B63). */
  prying: boolean;
  /** Whether the use clips (eat, drink, bandage) have been added to the animator. */
  useClips: boolean;
}

const CROUCHED: ReadonlySet<number> = new Set([PlayerState.Crouch, PlayerState.CrouchWalk]);
/** How far the hand drops at the bottom of a swap: the weapon arm swings back and the model shrinks. */
const LOWER_ARM = 0.7;
const LOWER_SCALE = 0.75;
const ARM_L = 9 * 4; // armL's x in a pose (JOINT_NAMES order)

/** Rook's hands (B63): what they show, and a frame's update. Made by the held-item chunk. */
export interface HeldHands {
  /** The item in the weapon hand and in the other hand ("" for empty). */
  readonly shown: string;
  readonly off: string;
  /** How far the weapon hand is lowered for a swap (0 up, 1 at the bottom). */
  readonly lowered: number;
  readonly model: THREE.Object3D | null;
  /** `broke`: a weapon that just broke in his hand ("" for none); its halves drop to `floor` in `world`. */
  update(dt: number, held: Held, broke: string, floor: number, world: THREE.Object3D): void;
}
type MakeHands = (grip: THREE.Object3D, offGrip: THREE.Object3D, startup: Readonly<Record<string, THREE.Object3D>>) => HeldHands;

/**
 * The hands (held-item models and swap motion) and the use clips load in a chunk after startup (B63).
 * Until then the startup crowbar, his first weapon, shows whenever it's what he holds.
 */
let makeHands: MakeHands | null = null;
let heldClips: readonly Clip[] = [];
let useClipOf: (item: string) => string | undefined = () => undefined;
export function setHeldModels(make: MakeHands, clips: readonly Clip[], clipOf: (item: string) => string | undefined): void {
  makeHands = make;
  heldClips = clips;
  useClipOf = clipOf;
}

/** Rook's visual per simulation, for the debug readout and the fishing line. */
const rooks = new WeakMap<Simulation, RookAnim>();

/** What Rook's hands show (B63): the weapon hand's item and the other hand's ("" for empty). */
export function shownHeld(sim: Simulation): { item: string; off: string } {
  const a = rooks.get(sim);
  if (!a) return { item: '', off: '' };
  return a.hands ? { item: a.hands.shown, off: a.hands.off } : { item: a.crowbar.visible ? 'crowbar' : '', off: '' };
}

/** The tip of the rod in Rook's hand, in world space (where the line starts); false while he isn't holding one. */
export function rodTip(sim: Simulation, out: THREE.Vector3): boolean {
  const rod = rooks.get(sim)?.hands?.model;
  if (rod?.userData.rodLength === undefined || !rod.visible) return false;
  rod.updateWorldMatrix(true, false);
  rod.localToWorld(out.set(0, rod.userData.rodLength as number, 0));
  return true;
}

/**
 * In a vehicle (B35): out of sight inside a pickup; up on the seat of a bicycle or motorbike
 * (crouched; the hands are empty while seated). Returns whether he rides in the open.
 */
function seat(obj: THREE.Object3D, seated: number): boolean {
  obj.visible = seated !== 2;
  if (seated === 1) obj.position.y += 0.45;
  return seated === 1 || seated === 3; // 3: hanging from a zipline's trolley (B52)
}

/** Rook, drawn as one skinned mesh per kind of surface (the joints stay posable), with a hand slot in each hand. */
export function createRookVisual(): THREE.Object3D {
  const rig = character(kit, 'rook', { phase: 0, stride: 0, weapon: false });
  const grip = attachItem(rig, 'weaponHand', new THREE.Group());
  grip.name = 'hand';
  const bar = crowbar(kit); // in startup, so drawn with the rig
  grip.add(bar);
  const offGrip = attachItem(rig, 'offHand', new THREE.Group());
  offGrip.name = 'off-hand';
  skinRig(rig.root);
  const anim: RookAnim = {
    rig,
    rest: captureRest(rig),
    animator: new Animator(ROOK_LOCOMOTION, ROOK_ACTIONS),
    time: -1,
    state: PlayerState.Idle,
    speed: 0,
    rot: 0,
    swingId: 0,
    grip,
    offGrip,
    crowbar: bar,
    hands: null,
    prying: false,
    useClips: false,
  };
  rig.root.userData.anim = anim;
  rig.root.userData.character = 'rook'; // photo mode poses and hides him (B54)
  return rig.root;
}

/** The swing clip's impact frame, as a fraction of the clip (the strike between wind-up and follow-through). */
const SWING_IMPACT = 0.5;

/**
 * Drives Rook's animator from the simulation each frame: locomotion, crouch, dodge and lean (B07),
 * and swings timed so the clip's impact frame lands on the weapon's (B08). His hands show what the
 * simulation says he holds (B63), a search plays the pry clip, using food, water or a bandage plays
 * its clip, and a weapon that breaks snaps in two.
 */
export function rookAnimation(sim: Simulation, player: PlayerHandle, content: Content): VisualUpdate {
  const { Player, Attack } = player;
  const swingClip = ROOK_ACTIONS.find((c) => c.id === 'rook-swing');
  // Hit flinches (B09: zombies hit back).
  let hitPending = false;
  sim.events.on('combat/hit', (e) => {
    if (e.target === player.eid && !e.killed) hitPending = true;
  });
  let used = '';
  sim.events.on('survival/used', (e) => void (used = e.item));
  let broke = '';
  sim.events.on('combat/weaponBroke', (e) => void (e.eid === player.eid && (broke = e.weapon)));
  const windupOf = (e: number) =>
    (content.weapons.all[Attack.weapon[e] ?? -1]?.windup ?? content.balance.combat.unarmed.windup) * (Attack.scale[e] ?? 1);
  return (obj, eid, time) => {
    const a = obj.userData.anim as RookAnim | undefined;
    if (!a) return;
    rooks.set(sim, a);
    const dt = a.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - a.time));
    a.time = time;
    const { Velocity: V } = sim.c;
    const speed = Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0);
    const held = heldItem(sim, eid);
    const raw = Player.state[eid] ?? PlayerState.Idle;
    const state = held.kind === 'rod' && raw === PlayerState.Repair ? PlayerState.Idle : raw; // reeling isn't hammering
    updateHands(a, dt, held, broke, sim.c.Transform.y[eid] ?? 0, obj);
    broke = '';
    playStateClips(a, state, hitPending);
    playActionClips(a, used, (getScavenge(sim)?.progress() ?? 0) > 0);
    hitPending = false;
    used = '';
    const swingId = Attack.swingId[eid] ?? 0;
    if (swingId !== a.swingId && swingClip) {
      a.swingId = swingId;
      a.animator.play('rook-swing', 0.04, (SWING_IMPACT * swingClip.duration) / windupOf(eid));
    }
    const seated = seat(obj, Player.seated[eid] ?? 0);
    a.state = state;
    a.animator.setLocomotion(speed, seated || CROUCHED.has(state));
    if (dt > 0) {
      let turn = obj.rotation.y - a.rot;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      a.animator.lean((speed - a.speed) / dt, turn / dt);
    }
    a.speed = speed;
    a.rot = obj.rotation.y;
    const pose = a.animator.update(dt);
    const lowered = a.hands?.lowered ?? 0;
    pose[ARM_L] = (pose[ARM_L] ?? 0) + lowered * LOWER_ARM;
    applyPose(a.rig, a.rest, pose);
    a.grip.scale.setScalar(1 - lowered * (1 - LOWER_SCALE));
  };
}

/** The hands once their chunk is in; before, the startup crowbar shows while it's what he holds. */
function updateHands(a: RookAnim, dt: number, held: Held, broke: string, floor: number, obj: THREE.Object3D): void {
  if (!a.hands && makeHands) a.hands = makeHands(a.grip, a.offGrip, { crowbar: a.crowbar });
  if (!a.hands) {
    a.crowbar.visible = held.item === 'crowbar' && !broke;
    return;
  }
  let world = obj;
  while (world.parent) world = world.parent;
  a.hands.update(dt, held, broke, floor, world);
}

/**
 * The clip for an item just used (eat, drink, bandage) once the use clips have loaded, and the pry
 * clip for as long as a search lasts (B63).
 */
function playActionClips(a: RookAnim, used: string, prying: boolean): void {
  if (!a.useClips && heldClips.length) {
    a.animator.addClips(heldClips);
    a.useClips = true;
  }
  const clip = used ? useClipOf(used) : undefined;
  if (clip && a.animator.has(clip)) a.animator.play(clip, 0.08);
  if (prying === a.prying) return;
  if (prying) a.animator.play('rook-pry', 0.15);
  else a.animator.stop(0.2);
  a.prying = prying;
}

/** Clips on state changes: dodge roll, going down and getting up, hit flinch, hammering at a wall (B10). */
function playStateClips(a: RookAnim, state: number, hit: boolean): void {
  const was = a.state;
  if (state === PlayerState.Dodge && was !== PlayerState.Dodge) a.animator.play('rook-dodge', 0.05);
  if (state === PlayerState.Down && was !== PlayerState.Down) a.animator.play('rook-death', 0.08);
  if (state !== PlayerState.Down && was === PlayerState.Down) a.animator.stop(0.3); // back on his feet
  if (hit && state !== PlayerState.Down) a.animator.play('rook-hit', 0.04);
  if (state === PlayerState.Repair && was !== PlayerState.Repair) a.animator.play('rook-build', 0.15); // loops while he hammers
  if (was === PlayerState.Repair && state !== PlayerState.Repair && state !== PlayerState.Down && state !== PlayerState.Dodge)
    a.animator.stop(0.2);
}
