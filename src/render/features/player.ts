import type * as THREE from 'three';
import { attachItem, BuildKit, character, crowbar, type CharacterRig } from '../../assets';
import { ROOK_ACTIONS, ROOK_LOCOMOTION } from '../../assets/clips/rook';
import { PlayerState, type PlayerStores } from '../../sim/player';
import type { Simulation } from '../../sim/simulation';
import { Animator } from '../anim/animator';
import { applyPose, captureRest, type RestPose } from '../anim/pose';
import type { VisualUpdate } from '../bridge';
import { compactRig } from '../compactRig';

const kit = new BuildKit('player-visuals');

interface RookAnim {
  rig: CharacterRig;
  rest: RestPose;
  animator: Animator;
  time: number;
  state: number;
  speed: number;
  rot: number;
}

/** Rook with the crowbar in the weapon-hand socket, compacted per joint so the joints stay posable. */
export function createRookVisual(): THREE.Object3D {
  const rig = character(kit, 'rook', { phase: 0, stride: 0, weapon: false });
  attachItem(rig, 'weaponHand', crowbar(kit));
  compactRig(rig.root);
  const anim: RookAnim = {
    rig,
    rest: captureRest(rig),
    animator: new Animator(ROOK_LOCOMOTION, ROOK_ACTIONS),
    time: -1,
    state: PlayerState.Idle,
    speed: 0,
    rot: 0,
  };
  rig.root.userData.anim = anim;
  return rig.root;
}

/** Drives Rook's animator from the simulation each frame (B07): locomotion, crouch, dodge, lean. */
export function rookAnimation(sim: Simulation, Player: PlayerStores): VisualUpdate {
  return (obj, eid, time) => {
    const a = obj.userData.anim as RookAnim | undefined;
    if (!a) return;
    const dt = a.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - a.time));
    a.time = time;
    const { Velocity: V } = sim.c;
    const speed = Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0);
    const state = Player.state[eid] ?? PlayerState.Idle;
    if (state === PlayerState.Dodge && a.state !== PlayerState.Dodge) a.animator.play('rook-dodge', 0.05);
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
