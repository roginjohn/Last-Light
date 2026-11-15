import type * as THREE from 'three';
import { attachItem, BuildKit, character, crowbar, type CharacterRig } from '../../assets';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import type { Content } from '../../content';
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
}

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
  };
  rig.root.userData.anim = anim;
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
    playStateClips(a, state, hitPending);
    hitPending = false;
    const swingId = Attack.swingId[eid] ?? 0;
    if (swingId !== a.swingId && swingClip) {
      a.swingId = swingId;
      a.animator.play('rook-swing', 0.04, (SWING_IMPACT * swingClip.duration) / windupOf(eid));
    }
    if (a.weapon) a.weapon.visible = (Attack.weapon[eid] ?? -1) >= 0;
    a.state = state;
    a.animator.setLocomotion(speed, state === PlayerState.Crouch || state === PlayerState.CrouchWalk);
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
