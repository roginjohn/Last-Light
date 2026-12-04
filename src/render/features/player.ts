import type * as THREE from 'three';
import { attachItem, BuildKit, character, crowbar, fishingRod, type CharacterRig } from '../../assets';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import type { Content } from '../../content';
import { arsenalOf } from '../../sim/arsenal/hook';
import { PlayerState, type PlayerHandle } from '../../sim/player';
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
  weapon: THREE.Object3D | null;
  /** The fishing rod (B27), made the first time he fishes. */
  rod: THREE.Object3D | null;
  /** The raised ranged weapon (B50) and its id ("" for none). */
  ranged: THREE.Object3D | null;
  rangedId: string;
}

/** Whether Rook holds the fishing rod (B27): the fishing visuals set it. */
const rodOn = new WeakMap<Simulation, boolean>();
const rods = new WeakMap<Simulation, THREE.Object3D>();
const CROUCHED: ReadonlySet<number> = new Set([PlayerState.Crouch, PlayerState.CrouchWalk]);

/**
 * In a vehicle (B35): out of sight inside a pickup; up on the seat of a bicycle or motorbike
 * (crouched, weapon away). The weapon shows when `armed` and on foot. Returns whether he rides in the open.
 */
function seat(obj: THREE.Object3D, weapon: THREE.Object3D | null | undefined, seated: number, armed: boolean): boolean {
  obj.visible = seated !== 2;
  if (seated === 1) obj.position.y += 0.45;
  if (weapon) weapon.visible = armed && !seated;
  return seated === 1 || seated === 3; // 3: hanging from a zipline's trolley (B52)
}

/** Builds a ranged weapon's model for Rook's hand (B50): the arsenal chunk sets it when it loads. */
const rangedModels = new WeakMap<Simulation, (id: string) => THREE.Object3D>();
export function setRangedModels(sim: Simulation, build: (id: string) => THREE.Object3D): void {
  rangedModels.set(sim, build);
}

export function holdRod(sim: Simulation, on: boolean): void {
  rodOn.set(sim, on);
}
/** The tip of the rod in Rook's hand, in world space (where the line starts); false before he's held it. */
export function rodTip(sim: Simulation, out: THREE.Vector3): boolean {
  const rod = rods.get(sim);
  if (!rod?.visible) return false;
  rod.updateWorldMatrix(true, false);
  rod.localToWorld(out.set(0, ROD_LENGTH, 0));
  return true;
}
const ROD_LENGTH = 1.9;
/** The rod's tilt in the hand (radians about the forearm's x axis). */
const ROD_TILT = 1.2;

/** Rook with the crowbar in the weapon-hand socket, drawn as one skinned mesh per kind of surface (the joints stay posable). */
export function createRookVisual(): THREE.Object3D {
  const rig = character(kit, 'rook', { phase: 0, stride: 0, weapon: false });
  const weapon = attachItem(rig, 'weaponHand', crowbar(kit));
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
    weapon,
    rod: null,
    ranged: null,
    rangedId: '',
  };
  rig.root.userData.anim = anim;
  rig.root.userData.character = 'rook'; // photo mode poses and hides him (B54)
  return rig.root;
}

/** The swing clip's impact frame, as a fraction of the clip (the strike between wind-up and follow-through). */
const SWING_IMPACT = 0.5;

/**
 * Drives Rook's animator from the simulation each frame: locomotion, crouch, dodge and lean (B07),
 * and swings timed so the clip's impact frame lands on the weapon's (B08). A broken weapon disappears.
 */
export function rookAnimation(sim: Simulation, player: PlayerHandle, content: Content): VisualUpdate {
  const { Player, Attack } = player;
  const swingClip = ROOK_ACTIONS.find((c) => c.id === 'rook-swing');
  // Hit flinches (B09: zombies hit back).
  let hitPending = false;
  sim.events.on('combat/hit', (e) => {
    if (e.target === player.eid && !e.killed) hitPending = true;
  });
  const windupOf = (e: number) =>
    (content.weapons.all[Attack.weapon[e] ?? -1]?.windup ?? content.balance.combat.unarmed.windup) * (Attack.scale[e] ?? 1);
  return (obj, eid, time) => {
    const a = obj.userData.anim as RookAnim | undefined;
    if (!a) return;
    const dt = a.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - a.time));
    a.time = time;
    const { Velocity: V } = sim.c;
    const speed = Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0);
    const state = Player.state[eid] ?? PlayerState.Idle;
    const fishing = rodOn.get(sim) ?? false;
    if (fishing && !a.rod) {
      a.rod = attachItem(a.rig, 'weaponHand', fishingRod(kit));
      a.rod.rotation.x = ROD_TILT; // out over the water
      rods.set(sim, a.rod);
    }
    if (a.rod) a.rod.visible = fishing;
    playStateClips(a, fishing && state === PlayerState.Repair ? PlayerState.Idle : state, hitPending);
    hitPending = false;
    const swingId = Attack.swingId[eid] ?? 0;
    if (swingId !== a.swingId && swingClip) {
      a.swingId = swingId;
      a.animator.play('rook-swing', 0.04, (SWING_IMPACT * swingClip.duration) / windupOf(eid));
    }
    // The raised ranged weapon (B50) takes the melee weapon's place in his hand.
    const ranged = arsenalOf(sim)?.ranged()?.weapon ?? '';
    if (ranged !== a.rangedId) {
      a.ranged?.removeFromParent();
      const build = rangedModels.get(sim);
      a.ranged = ranged && build ? attachItem(a.rig, 'weaponHand', build(ranged)) : null;
      a.rangedId = ranged;
    }
    const seated = seat(obj, a.weapon, Player.seated[eid] ?? 0, !fishing && !ranged && (Attack.weapon[eid] ?? -1) >= 0);
    if (a.ranged) a.ranged.visible = !fishing && !(Player.seated[eid] ?? 0);
    a.state = fishing && state === PlayerState.Repair ? PlayerState.Idle : state;
    a.animator.setLocomotion(speed, seated || CROUCHED.has(state));
    if (dt > 0) {
      let turn = obj.rotation.y - a.rot;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      a.animator.lean((speed - a.speed) / dt, turn / dt);
    }
    a.speed = speed;
    a.rot = obj.rotation.y;
    applyPose(a.rig, a.rest, a.animator.update(dt));
  };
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
