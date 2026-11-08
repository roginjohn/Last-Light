import { query } from 'bitecs';
import type * as THREE from 'three';
import { SIM_STEP } from '../core/fixedStep';
import { lerp, lerpAngle } from '../core/math';
import type { Simulation } from '../sim/simulation';
import { VisualPool, type VisualFactory } from './visualPool';

/**
 * A visual drawn as instances of one shared mesh (crowds, later crops and decals). The bridge owns
 * the per-entity handles; the visual packs and uploads instances in `flush()`.
 */
export interface InstancedVisual<P> {
  /** The mesh to add to the scene (once). */
  readonly object: THREE.Object3D;
  add(eid: number, params: P): number;
  remove(handle: number): void;
  setTransform(handle: number, x: number, y: number, z: number, rot: number): void;
  /** Called once per frame after all transforms are set. `time` is simulation time in seconds. */
  flush(camera: THREE.Camera, time: number): void;
  readonly stats: { instances: number; visible: number };
  dispose(): void;
}

/** Per-frame hook for a pooled visual, after its transform is set (e.g. procedural posing). `time` is sim time in seconds. */
export type VisualUpdate = (obj: THREE.Object3D, eid: number, time: number) => void;

type InstancedKind = { visual: InstancedVisual<unknown>; params: unknown };
type Live = { obj: THREE.Object3D; update: VisualUpdate | undefined } | { inst: InstancedKind; handle: number };

/**
 * Render bridge (BUILD_PLAN.md §3.5): maps sim entities to pooled visuals or instance slots and
 * copies interpolated transforms every frame. It only *reads* the simulation; presentation never
 * changes game state.
 */
export class RenderBridge {
  readonly pool = new VisualPool();
  private readonly instanced = new Map<string, InstancedKind>();
  private readonly updates = new Map<string, VisualUpdate>();
  private readonly instancedVisuals = new Set<InstancedVisual<unknown>>();
  private readonly live = new Map<number, Live>();
  private readonly seen = new Set<number>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {}

  register(kind: string, factory: VisualFactory, update?: VisualUpdate): void {
    if (this.instanced.has(kind)) throw new Error(`Visual "${kind}" registered twice`);
    this.pool.register(kind, factory);
    if (update) this.updates.set(kind, update);
  }

  /** Entities of `kind` become instances of `visual`, created with `params`. Several kinds may share one visual. */
  registerInstanced<P>(kind: string, visual: InstancedVisual<P>, params: P): void {
    if (this.instanced.has(kind) || this.pool.has(kind)) throw new Error(`Visual "${kind}" registered twice`);
    const v = visual as InstancedVisual<unknown>;
    this.instanced.set(kind, { visual: v, params });
    if (!this.instancedVisuals.has(v)) {
      this.instancedVisuals.add(v);
      this.scene.add(v.object);
    }
  }

  /** Interpolates between the previous and current sim tick (`alpha` 0..1), then flushes instanced visuals. */
  sync(alpha: number, camera: THREE.Camera): void {
    const { Transform, Visual } = this.sim.c;
    const time = Math.max(0, (this.sim.tick - 1 + alpha) * SIM_STEP);
    this.seen.clear();
    for (const eid of query(this.sim.world, [Transform, Visual])) {
      const entry = this.live.get(eid) ?? this.create(eid, Visual.kind[eid] ?? '');
      if (!entry) continue; // no visual registered for this kind (e.g. its feature is off on the render side)
      this.seen.add(eid);
      const x = lerp(Transform.px[eid]!, Transform.x[eid]!, alpha),
        y = lerp(Transform.py[eid]!, Transform.y[eid]!, alpha),
        z = lerp(Transform.pz[eid]!, Transform.z[eid]!, alpha),
        rot = lerpAngle(Transform.prot[eid]!, Transform.rot[eid]!, alpha);
      if ('obj' in entry) {
        entry.obj.position.set(x, y, z);
        entry.obj.rotation.y = rot;
        entry.update?.(entry.obj, eid, time);
      } else entry.inst.visual.setTransform(entry.handle, x, y, z, rot);
    }
    for (const [eid, entry] of this.live) {
      if (this.seen.has(eid)) continue;
      if ('obj' in entry) this.pool.release(entry.obj);
      else entry.inst.visual.remove(entry.handle);
      this.live.delete(eid);
    }
    for (const v of this.instancedVisuals) v.flush(camera, time);
  }

  private create(eid: number, kind: string): Live | undefined {
    const inst = this.instanced.get(kind);
    let entry: Live | undefined;
    if (inst) entry = { inst, handle: inst.visual.add(eid, inst.params) };
    else {
      const obj = this.pool.acquire(kind);
      if (!obj) return undefined;
      this.scene.add(obj);
      entry = { obj, update: this.updates.get(kind) };
    }
    this.live.set(eid, entry);
    return entry;
  }

  /** Entities currently shown (pooled objects and instances). */
  get visualCount(): number {
    return this.live.size;
  }

  /** Instances across all instanced visuals, and how many passed culling last frame. */
  get instanceStats(): { instances: number; visible: number } {
    let instances = 0,
      visible = 0;
    for (const v of this.instancedVisuals) {
      instances += v.stats.instances;
      visible += v.stats.visible;
    }
    return { instances, visible };
  }

  dispose(): void {
    for (const entry of this.live.values()) if ('obj' in entry) this.pool.release(entry.obj);
    this.live.clear();
    this.pool.dispose();
    for (const v of this.instancedVisuals) v.dispose();
    this.instancedVisuals.clear();
  }
}
