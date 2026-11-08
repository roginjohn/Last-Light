import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JOINT_NAMES, rigJoints, type CharacterRig } from '../../assets';
import { sampleJoint, type Clip, type JointOffsets } from '../../assets/clips/clip';

export interface CrowdBake {
  /** RGBA float texels: width = joints × 3 (a 3×4 matrix as three texels, one per row), one row per frame. */
  data: Float32Array;
  width: number;
  height: number;
  fps: number;
  /** Where each clip's frames start in the texture, in the clips' order. */
  clips: readonly { id: string; firstRow: number; frames: number; duration: number; speed: number }[];
}

/**
 * Bakes clips into an animation texture for rigid-part skinning (BUILD_PLAN.md §5.3): for every
 * frame, each joint's transform relative to the character root. The crowd shader reads these rows.
 * Leaves the rig back in its rest pose.
 */
export function bakeClips(rig: CharacterRig, clips: readonly Clip[], fps = 30): CrowdBake {
  const joints = rigJoints(rig);
  const rest = joints.map((j) => ({ rot: j.rotation.clone(), y: j.position.y }));
  const width = joints.length * 3;
  const layout = clips.map((c) => ({
    id: c.id,
    frames: Math.max(2, Math.round(c.duration * fps)),
    duration: c.duration,
    speed: c.speed,
    firstRow: 0,
  }));
  let row = 0;
  for (const l of layout) {
    l.firstRow = row;
    row += l.frames;
  }
  const data = new Float32Array(width * row * 4);
  const o: JointOffsets = { x: 0, y: 0, z: 0, py: 0 };
  const savedRoot = rig.root.matrix.clone();
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.root.scale.setScalar(1);

  clips.forEach((clip, ci) => {
    const { firstRow, frames } = layout[ci]!;
    for (let f = 0; f < frames; f++) {
      joints.forEach((j, ji) => {
        sampleJoint(clip, JOINT_NAMES[ji]!, f / frames, o);
        const r = rest[ji]!;
        j.rotation.set(r.rot.x + o.x, r.rot.y + o.y, r.rot.z + o.z);
        j.position.y = r.y + o.py;
      });
      rig.root.updateMatrixWorld(true);
      joints.forEach((j, ji) => {
        const e = j.matrixWorld.elements;
        const base = ((firstRow + f) * width + ji * 3) * 4;
        // Row-major 3×4: texel 0 = row 0, texel 1 = row 1, texel 2 = row 2.
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[base + r * 4 + c] = e[c * 4 + r]!;
      });
    }
  });

  joints.forEach((j, ji) => {
    j.rotation.copy(rest[ji]!.rot);
    j.position.y = rest[ji]!.y;
  });
  savedRoot.decompose(rig.root.position, rig.root.quaternion, rig.root.scale);
  rig.root.updateMatrixWorld(true);
  return { data, width, height: row, fps, clips: layout };
}

/**
 * Merges a crowd-LOD character into one geometry for instancing. Each vertex is stored in its
 * joint's local space, with `aJoint` (joint index), `color` (its material colour) and `aTintMask`
 * (1 on parts drawn in `tintMarker`, which each instance recolours).
 */
export function crowdGeometry(rig: CharacterRig, tintMarker: THREE.ColorRepresentation): THREE.BufferGeometry {
  const joints = rigJoints(rig);
  const marker = new THREE.Color(tintMarker);
  rig.root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const inv = new THREE.Matrix4();
  rig.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    let p: THREE.Object3D | null = obj.parent;
    while (p && !joints.includes(p as THREE.Group)) p = p.parent;
    const ji = p ? joints.indexOf(p as THREE.Group) : -1;
    if (ji < 0) throw new Error('crowd mesh is not attached to a joint');
    const src = obj.geometry as THREE.BufferGeometry;
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(inv.copy(joints[ji]!.matrixWorld).invert().multiply(obj.matrixWorld));
    const n = g.getAttribute('position').count;
    const color = (obj.material as THREE.MeshStandardMaterial).color;
    const tinted = color.equals(marker) ? 1 : 0;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([color.r, color.g, color.b], i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aJoint', new THREE.Float32BufferAttribute(new Float32Array(n).fill(ji), 1));
    g.setAttribute('aTintMask', new THREE.Float32BufferAttribute(new Float32Array(n).fill(tinted), 1));
    parts.push(g);
  });
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  if (!merged) throw new Error('crowd geometry merge failed');
  merged.computeBoundingSphere();
  return merged;
}
