import type * as THREE from 'three';
import { BuildKit, character } from '../../assets';
import { compactRig } from '../compactRig';

const kit = new BuildKit('sandbox-visuals');

/** Visual for the sandbox probe: Rook (static pose until animation arrives in B07). */
export function createProbeVisual(): THREE.Object3D {
  const rig = character(kit, 'rook', { phase: 0.4, stride: 0.15 });
  compactRig(rig.root);
  return rig.root;
}
