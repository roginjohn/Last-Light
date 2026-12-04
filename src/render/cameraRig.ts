import * as THREE from 'three';
import { damp } from '../core/math';
import { applyDeadzone, clamp, decayTrauma, lookAhead, orthoHalfHeight, shakeOffset } from './cameraMath';

export type CameraMode = 'perspective' | 'orthographic';

export interface CameraSettings {
  mode: CameraMode;
  /** Vertical field of view (degrees), perspective mode. Mockup 16: 38°. */
  fov: number;
  /** Elevation above the ground plane (degrees). Mockup 16: 42°. */
  pitch: number;
  /** Yaw (radians); 45° gives the isometric feel. The player can turn it (M1): it eases toward the target. */
  yaw: number;
  minDistance: number;
  maxDistance: number;
  /** 0..1 multiplier for screen shake (accessibility setting in B11). */
  shakeScale: number;
}

const DEFAULT_CAMERA: CameraSettings = {
  mode: 'perspective',
  fov: 38,
  pitch: 42,
  yaw: Math.PI / 4,
  minDistance: 10,
  maxDistance: 34,
  shakeScale: 1,
};

/**
 * Gameplay camera (BUILD_PLAN.md §5.2): smoothed follow with deadzone and look-ahead, zoom,
 * perspective/orthographic modes, optional bounds, and trauma-based shake applied as an offset
 * (never to the character).
 */
export class CameraRig {
  readonly settings: CameraSettings;
  private readonly persp: THREE.PerspectiveCamera;
  private readonly ortho: THREE.OrthographicCamera;
  private readonly focus = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private aspect = 1;
  private trauma = 0;
  private time = 0;
  private bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  distance: number;
  private targetDistance: number;
  private yawTarget: number;

  constructor(settings: Partial<CameraSettings> = {}, distance = 16.5) {
    this.settings = { ...DEFAULT_CAMERA, ...settings };
    this.distance = this.targetDistance = clamp(distance, this.settings.minDistance, this.settings.maxDistance);
    this.yawTarget = this.settings.yaw;
    this.persp = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.5, 220);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 300);
  }

  get camera(): THREE.Camera {
    return this.settings.mode === 'perspective' ? this.persp : this.ortho;
  }

  get mode(): CameraMode {
    return this.settings.mode;
  }

  /** Applies player camera settings (B11). Distance is clamped to the zoom range; the change eases in. */
  configure(o: { mode: CameraMode; fov: number; distance: number }): void {
    this.settings.mode = o.mode;
    this.settings.fov = o.fov;
    this.targetDistance = clamp(o.distance, this.settings.minDistance, this.settings.maxDistance);
    this.updateProjection();
  }

  /** The distance the camera is easing toward (what zoom steps change). */
  get zoomTarget(): number {
    return this.targetDistance;
  }

  /** Turns the camera by `radians` (positive = clockwise seen from above); it eases there. */
  turnBy(radians: number): void {
    this.yawTarget += radians;
  }

  /** Snaps the turn target to the nearest `step` (default 45°), e.g. when a drag ends. */
  snapYaw(step = Math.PI / 4): void {
    this.yawTarget = Math.round(this.yawTarget / step) * step;
  }

  /** Where the yaw is heading (radians). */
  get yawGoal(): number {
    return this.yawTarget;
  }

  /** Positive steps zoom out. */
  zoom(steps: number): void {
    this.targetDistance = clamp(this.targetDistance * Math.pow(1.12, steps), this.settings.minDistance, this.settings.maxDistance);
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  setBounds(b: { minX: number; maxX: number; minZ: number; maxZ: number } | null): void {
    this.bounds = b;
  }

  /** Jumps straight to a target (no smoothing), e.g. on load. */
  snapTo(x: number, z: number, y = 0.6): void {
    this.focus.set(x, y, z);
    this.desired.copy(this.focus);
    this.place();
  }

  /** Follows a target moving at (vx, vz) m/s, standing at height `y` (a roof, B52). Call once per frame after the sim updates. */
  update(targetX: number, targetZ: number, vx: number, vz: number, dt: number, y = 0): void {
    this.time += dt;
    const lead = lookAhead(vx, vz, 0.35, 2.5);
    const held = applyDeadzone(this.desired.x, this.desired.z, targetX + lead.x, targetZ + lead.z, 0.4);
    this.desired.set(held.x, y + 0.6, held.z);
    if (this.bounds) {
      this.desired.x = clamp(this.desired.x, this.bounds.minX, this.bounds.maxX);
      this.desired.z = clamp(this.desired.z, this.bounds.minZ, this.bounds.maxZ);
    }
    this.focus.lerp(this.desired, damp(0.15, dt));
    this.distance += (this.targetDistance - this.distance) * damp(0.12, dt);
    this.settings.yaw += (this.yawTarget - this.settings.yaw) * damp(0.1, dt);
    this.trauma = decayTrauma(this.trauma, dt);
    this.place();
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(height, 1);
    this.updateProjection();
  }

  private place(): void {
    const { pitch, yaw } = this.settings;
    const p = THREE.MathUtils.degToRad(pitch);
    const offset = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p)).multiplyScalar(this.distance);
    const shake = shakeOffset(this.trauma, this.time, 0.35 * this.settings.shakeScale);
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const cam of [this.persp, this.ortho]) {
      cam.position.copy(this.focus).add(offset).addScaledVector(right, shake.x);
      cam.position.y += shake.y;
      cam.lookAt(this.focus.x + right.x * shake.x, this.focus.y + shake.y, this.focus.z + right.z * shake.x);
      cam.rotateZ(shake.roll * this.settings.shakeScale);
    }
    if (this.settings.mode === 'orthographic') this.updateProjection();
  }

  private updateProjection(): void {
    this.persp.aspect = this.aspect;
    this.persp.fov = this.settings.fov;
    this.persp.updateProjectionMatrix();
    const hh = orthoHalfHeight(this.distance, this.settings.fov);
    Object.assign(this.ortho, { left: -hh * this.aspect, right: hh * this.aspect, top: hh, bottom: -hh });
    this.ortho.updateProjectionMatrix();
  }

  get focusPoint(): THREE.Vector3 {
    return this.focus;
  }
}
