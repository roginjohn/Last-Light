import type * as THREE from 'three';
import { BuildKit, character, type CharacterRig } from '../../assets';
import { damp } from '../../core/math';
import { PlayerState, type PlayerStores } from '../../sim/player';
import type { Simulation } from '../../sim/simulation';
import { compactRig } from '../compactRig';

const kit = new BuildKit('player-visuals');

interface RookPose {
  rig: CharacterRig;
  rest: { bodyY: number; torsoX: number };
  phase: number;
  time: number;
  crouch: number;
  lean: number;
}

/** Rook, compacted per joint so the joints can still be posed. */
export function createRookVisual(): THREE.Object3D {
  const rig = character(kit, 'rook', { phase: 0, stride: 0 });
  compactRig(rig.root);
  const pose: RookPose = {
    rig,
    rest: { bodyY: rig.body.position.y, torsoX: rig.torso.rotation.x },
    phase: 0,
    time: -1,
    crouch: 0,
    lean: 0,
  };
  rig.root.userData.pose = pose;
  return rig.root;
}

/**
 * Placeholder procedural pose until the animation system (B07): a stride that follows distance
 * travelled (so feet don't skate), crouch height, and forward lean for sprinting and dodging.
 */
export function rookPoser(sim: Simulation, Player: PlayerStores): (obj: THREE.Object3D, eid: number, time: number) => void {
  return (obj, eid, time) => {
    const p = obj.userData.pose as RookPose | undefined;
    if (!p) return;
    const dt = p.time < 0 ? 0 : Math.min(0.1, Math.max(0, time - p.time));
    p.time = time;
    const { Velocity: V } = sim.c;
    const speed = Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0);
    const state = Player.state[eid] ?? PlayerState.Idle;
    const crouching = state === PlayerState.Crouch || state === PlayerState.CrouchWalk;
    const lean = state === PlayerState.Dodge ? 0.45 : state === PlayerState.Sprint ? 0.2 : crouching ? 0.3 : 0;
    p.crouch += ((crouching ? 1 : state === PlayerState.Dodge ? 0.5 : 0) - p.crouch) * damp(0.05, dt);
    p.lean += (lean - p.lean) * damp(0.06, dt);

    const strideLength = state === PlayerState.Sprint ? 1.9 : 1.3; // metres per full cycle
    p.phase = (p.phase + (speed * dt * Math.PI * 2) / strideLength) % (Math.PI * 2);
    const amp = Math.min(0.6, speed * 0.11) * (1 - 0.4 * p.crouch);
    const s = Math.sin(p.phase);
    const { rig } = p;
    rig.body.position.y = p.rest.bodyY - 0.28 * p.crouch;
    rig.torso.rotation.x = p.rest.torsoX + p.lean;
    rig.legs.forEach((leg, i) => {
      const side = i === 0 ? s : -s;
      leg.rotation.x = side * amp - 0.9 * p.crouch;
      const shin = rig.shins[i];
      if (shin) shin.rotation.x = Math.max(0, -side) * amp * 1.4 + 1.15 * p.crouch;
    });
    rig.arms.forEach((arm, i) => {
      arm.rotation.x = (i === 0 ? -s : s) * amp * 0.8 - 0.2 * p.crouch;
    });
  };
}
