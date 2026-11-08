import * as THREE from 'three';
import { damp } from '../core/math';

/** Fixed 45° yaw, so "screen up" is this world direction. Shared with input mapping. */
const CAMERA_YAW = Math.PI / 4;

/**
 * Minimal follow camera for B02: fixed angle, frame-rate-independent smoothing.
 * The full rig (zoom bands, look-ahead, deadzone, ortho mode, shake) arrives in B03.
 */
export class FollowCamera {
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 120);
  private readonly target = new THREE.Vector3();
  private readonly offset: THREE.Vector3;

  constructor(distance = 15, pitchDeg = 42) {
    const p = THREE.MathUtils.degToRad(pitchDeg);
    this.offset = new THREE.Vector3(Math.sin(CAMERA_YAW) * Math.cos(p), Math.sin(p), Math.cos(CAMERA_YAW) * Math.cos(p)).multiplyScalar(
      distance,
    );
    this.camera.position.copy(this.offset);
    this.camera.lookAt(0, 0, 0);
  }

  /** Smoothly follows a world point; `dt` in seconds. */
  follow(x: number, z: number, dt: number): void {
    const k = damp(0.18, dt);
    this.target.x += (x - this.target.x) * k;
    this.target.z += (z - this.target.z) * k;
    this.camera.position.copy(this.target).add(this.offset);
    this.camera.lookAt(this.target.x, 0.6, this.target.z);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }
}

/** Converts a screen-space move axis (x right, y up) into a world-space XZ direction for this camera. */
export function screenToWorldMove(ax: number, ay: number): { x: number; z: number } {
  if (ax === 0 && ay === 0) return { x: 0, z: 0 };
  // Camera looks along -offset; screen up = away from the camera on the ground plane.
  const fx = -Math.sin(CAMERA_YAW),
    fz = -Math.cos(CAMERA_YAW); // forward
  const rx = Math.cos(CAMERA_YAW),
    rz = -Math.sin(CAMERA_YAW); // right
  return { x: rx * ax + fx * ay, z: rz * ax + fz * ay };
}
