import * as THREE from 'three';
import { JOINT_NAMES, rigJoints, type CharacterRig } from '../../assets';
import { sampleJoint, type Clip, type JointOffsets } from '../../assets/clips/clip';

export const JOINT_COUNT = JOINT_NAMES.length;
/** Floats per joint in a Pose: rotation offsets x, y, z and height offset py. */
const STRIDE = 4;

/** Offsets for every joint (JOINT_NAMES order), added to the rig's rest pose. */
export type Pose = Float32Array;
export const createPose = (): Pose => new Float32Array(JOINT_COUNT * STRIDE);

export interface RestPose {
  rot: THREE.Euler[];
  y: number[];
}

/** The rig's built pose, which clips offset from. */
export function captureRest(rig: CharacterRig): RestPose {
  const joints = rigJoints(rig);
  return { rot: joints.map((j) => j.rotation.clone()), y: joints.map((j) => j.position.y) };
}

const tmp: JointOffsets = { x: 0, y: 0, z: 0, py: 0 };

/** Samples a whole clip into `out` at normalised time `t`. */
export function sampleClip(clip: Clip, t: number, out: Pose): Pose {
  for (let j = 0; j < JOINT_COUNT; j++) {
    sampleJoint(clip, JOINT_NAMES[j]!, t, tmp);
    out[j * STRIDE] = tmp.x;
    out[j * STRIDE + 1] = tmp.y;
    out[j * STRIDE + 2] = tmp.z;
    out[j * STRIDE + 3] = tmp.py;
  }
  return out;
}

/** Sets the rig's joints to rest + pose. */
export function applyPose(rig: CharacterRig, rest: RestPose, pose: Pose): void {
  rigJoints(rig).forEach((j, i) => {
    const r = rest.rot[i]!;
    j.rotation.set(r.x + pose[i * STRIDE]!, r.y + pose[i * STRIDE + 1]!, r.z + pose[i * STRIDE + 2]!);
    j.position.y = rest.y[i]! + pose[i * STRIDE + 3]!;
  });
}

const savedRoot = new THREE.Matrix4();

/**
 * Writes each joint's transform relative to the character root, as row-major 3×4 matrices
 * (12 floats per joint, the crowd animation-texture layout), into `out` at `offset`.
 */
export function writeJointMatrices(rig: CharacterRig, rest: RestPose, pose: Pose, out: Float32Array, offset = 0): void {
  applyPose(rig, rest, pose);
  savedRoot.copy(rig.root.matrix);
  rig.root.matrix.identity();
  rig.root.matrixWorld.identity();
  for (const child of rig.root.children) child.updateMatrixWorld(true);
  rigJoints(rig).forEach((j, ji) => {
    const e = j.matrixWorld.elements;
    const base = offset + ji * 12;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[base + r * 4 + c] = e[c * 4 + r]!;
  });
  rig.root.matrix.copy(savedRoot);
  rig.root.updateMatrixWorld(true);
}
