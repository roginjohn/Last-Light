import { query } from 'bitecs';
import type * as THREE from 'three';
import { lerp, lerpAngle } from '../core/math';
import type { Simulation } from '../sim/simulation';
import { VisualPool, type VisualFactory } from './visualPool';

/**
 * Render bridge (BUILD_PLAN.md §3.5): maps sim entities to pooled visuals and copies interpolated
 * transforms every frame. It only *reads* the simulation; presentation never changes game state.
 */
export class RenderBridge {
  readonly pool = new VisualPool();
  private readonly live = new Map<number, THREE.Object3D>();
  private readonly seen = new Set<number>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {}

  register(kind: string, factory: VisualFactory): void {
    this.pool.register(kind, factory);
  }

  /** Interpolates between the previous and current sim tick (`alpha` 0..1). */
  sync(alpha: number): void {
    const { Transform, Visual } = this.sim.c;
    this.seen.clear();
    for (const eid of query(this.sim.world, [Transform, Visual])) {
      let obj = this.live.get(eid);
      if (!obj) {
        // No visual registered for this kind (e.g. its feature is off on the render side): skip it.
        const made = this.pool.acquire(Visual.kind[eid] ?? '');
        if (!made) continue;
        obj = made;
        this.live.set(eid, obj);
        this.scene.add(obj);
      }
      this.seen.add(eid);
      obj.position.set(
        lerp(Transform.px[eid]!, Transform.x[eid]!, alpha),
        lerp(Transform.py[eid]!, Transform.y[eid]!, alpha),
        lerp(Transform.pz[eid]!, Transform.z[eid]!, alpha),
      );
      obj.rotation.y = lerpAngle(Transform.prot[eid]!, Transform.rot[eid]!, alpha);
    }
    for (const [eid, obj] of this.live) {
      if (this.seen.has(eid)) continue;
      this.pool.release(obj);
      this.live.delete(eid);
    }
  }

  get visualCount(): number {
    return this.live.size;
  }

  dispose(): void {
    for (const obj of this.live.values()) this.pool.release(obj);
    this.live.clear();
    this.pool.dispose();
  }
}
