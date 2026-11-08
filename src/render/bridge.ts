import { query } from 'bitecs';
import type * as THREE from 'three';
import { lerp, lerpAngle } from '../core/math';
import type { Simulation } from '../sim/simulation';

export type VisualFactory = () => THREE.Object3D;

/**
 * Render bridge (BUILD_PLAN.md §3.5): maps sim entities to visuals and copies interpolated
 * transforms every frame. It only *reads* the simulation; presentation never changes game state.
 */
export class RenderBridge {
  private readonly factories = new Map<string, VisualFactory>();
  private readonly live = new Map<number, THREE.Object3D>();
  private readonly seen = new Set<number>();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly sim: Simulation,
  ) {}

  register(kind: string, factory: VisualFactory): void {
    if (this.factories.has(kind)) throw new Error(`Visual "${kind}" registered twice`);
    this.factories.set(kind, factory);
  }

  /** Interpolates between the previous and current sim tick (`alpha` 0..1). */
  sync(alpha: number): void {
    const { Transform, Visual } = this.sim.c;
    this.seen.clear();
    for (const eid of query(this.sim.world, [Transform, Visual])) {
      this.seen.add(eid);
      let obj = this.live.get(eid);
      if (!obj) {
        const kind = Visual.kind[eid] ?? '';
        const make = this.factories.get(kind);
        if (!make) continue; // no visual registered for this kind (e.g. feature flag off on the render side)
        obj = make();
        this.live.set(eid, obj);
        this.scene.add(obj);
      }
      obj.position.set(
        lerp(Transform.px[eid]!, Transform.x[eid]!, alpha),
        lerp(Transform.py[eid]!, Transform.y[eid]!, alpha),
        lerp(Transform.pz[eid]!, Transform.z[eid]!, alpha),
      );
      obj.rotation.y = lerpAngle(Transform.prot[eid]!, Transform.rot[eid]!, alpha);
    }
    for (const [eid, obj] of this.live) {
      if (this.seen.has(eid)) continue;
      obj.removeFromParent();
      this.live.delete(eid);
    }
  }

  get visualCount(): number {
    return this.live.size;
  }
}
