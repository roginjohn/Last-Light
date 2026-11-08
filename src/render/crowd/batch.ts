import * as THREE from 'three';
import type { InstancedVisual } from '../bridge';
import type { CrowdBake } from './bake';
import { animTexture, createCrowdMaterials, type CrowdMaterials } from './material';

/** Per-kind settings the bridge passes when an entity of that kind appears. */
export interface CrowdParams {
  /** Which baked clip plays (index into `bake.clips`). */
  clip: number;
  /** Ground speed the entity moves at (m/s); scales the clip so feet match. Ignored for in-place clips. */
  speed: number;
  /** Colours for tint-masked parts; each instance picks one from its entity id. */
  tints: readonly THREE.ColorRepresentation[];
}

/** Radius (m) of the sphere tested against the view; generous so shadows of zombies just off-screen still draw. */
const CULL_RADIUS = 2;

/**
 * One instanced draw call for every character of one archetype (BUILD_PLAN.md §5.3). Instances are
 * frustum-culled on the CPU and packed each frame, so the GPU only skins visible zombies.
 */
export class CrowdBatch implements InstancedVisual<CrowdParams> {
  readonly object: THREE.InstancedMesh;
  private readonly mats: CrowdMaterials;
  private readonly anim: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  // Per-handle CPU state.
  private readonly pose: Float32Array; // x, y, z, rot
  private readonly animState: Float32Array; // firstRow, frames, phase, fps
  private readonly tintState: Float32Array; // r, g, b
  private readonly live: number[] = [];
  private readonly slotOf: Int32Array;
  private readonly freeHandles: number[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly viewProj = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly color = new THREE.Color();
  private _visible = 0;

  constructor(
    geometry: THREE.BufferGeometry,
    private readonly bake: CrowdBake,
    readonly capacity: number,
    shadows: boolean,
  ) {
    this.mats = createCrowdMaterials(animTexture(bake));
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aAnim', this.anim);
    geometry.setAttribute('aTint', this.tint);
    const mesh = new THREE.InstancedMesh(geometry, this.mats.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = this.mats.depth;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.frustumCulled = false; // culled per instance in flush()
    mesh.count = 0;
    this.object = mesh;
    this.pose = new Float32Array(capacity * 4);
    this.animState = new Float32Array(capacity * 4);
    this.tintState = new Float32Array(capacity * 3);
    this.slotOf = new Int32Array(capacity).fill(-1);
    for (let h = capacity - 1; h >= 0; h--) this.freeHandles.push(h);
  }

  add(eid: number, p: CrowdParams): number {
    const h = this.freeHandles.pop();
    if (h === undefined) throw new Error(`crowd batch full (${this.capacity})`);
    const clip = this.bake.clips[p.clip];
    if (!clip) throw new Error(`unknown clip index ${p.clip}`);
    const hash = mix(eid);
    const rate = clip.speed > 0 ? p.speed / clip.speed : 1;
    this.animState.set([clip.firstRow, clip.frames, ((hash % 1000) / 1000) * clip.frames, (clip.frames / clip.duration) * rate], h * 4);
    this.color.set(p.tints.length ? p.tints[(hash >>> 10) % p.tints.length]! : '#ffffff');
    this.tintState.set([this.color.r, this.color.g, this.color.b], h * 3);
    this.slotOf[h] = this.live.length;
    this.live.push(h);
    return h;
  }

  remove(h: number): void {
    const slot = this.slotOf[h] ?? -1;
    if (slot < 0) return;
    const last = this.live.pop();
    if (last !== undefined && last !== h) {
      this.live[slot] = last;
      this.slotOf[last] = slot;
    }
    this.slotOf[h] = -1;
    this.freeHandles.push(h);
  }

  setTransform(h: number, x: number, y: number, z: number, rot: number): void {
    this.pose.set([x, y, z, rot], h * 4);
  }

  /** Culls against the camera and uploads the visible instances. `time` is animation time in seconds. */
  flush(camera: THREE.Camera, time: number): void {
    this.mats.time.value = time;
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProj);
    const m = this.object.instanceMatrix.array as Float32Array;
    const a = this.anim.array as Float32Array,
      t = this.tint.array as Float32Array;
    let n = 0;
    for (const h of this.live) {
      const x = this.pose[h * 4]!,
        y = this.pose[h * 4 + 1]!,
        z = this.pose[h * 4 + 2]!,
        r = this.pose[h * 4 + 3]!;
      this.sphere.center.set(x, y + 1, z);
      this.sphere.radius = CULL_RADIUS;
      if (!this.frustum.intersectsSphere(this.sphere)) continue;
      const c = Math.cos(r),
        s = Math.sin(r);
      m.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1], n * 16);
      a.set(this.animState.subarray(h * 4, h * 4 + 4), n * 4);
      t.set(this.tintState.subarray(h * 3, h * 3 + 3), n * 3);
      n++;
    }
    this.object.count = n;
    this._visible = n;
    if (n > 0) {
      this.object.instanceMatrix.clearUpdateRanges();
      this.object.instanceMatrix.addUpdateRange(0, n * 16);
      this.object.instanceMatrix.needsUpdate = true;
      this.anim.clearUpdateRanges();
      this.anim.addUpdateRange(0, n * 4);
      this.anim.needsUpdate = true;
      this.tint.clearUpdateRanges();
      this.tint.addUpdateRange(0, n * 3);
      this.tint.needsUpdate = true;
    }
  }

  get stats(): { instances: number; visible: number } {
    return { instances: this.live.length, visible: this._visible };
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.dispose();
    this.mats.dispose();
  }
}

/** Small integer hash so phase and tint look random but stay stable per entity. */
function mix(n: number): number {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
