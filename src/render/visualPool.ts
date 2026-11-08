import type * as THREE from 'three';
import { disposeObject } from './dispose';

export type VisualFactory = () => THREE.Object3D;

/**
 * Visual pools keyed by visual kind (BUILD_PLAN.md §3.5). Released visuals are kept and reused
 * instead of rebuilt, so spawning and despawning (zombies, loot, decals later) doesn't allocate
 * geometry or churn the GPU.
 */
export class VisualPool {
  private readonly factories = new Map<string, VisualFactory>();
  private readonly free = new Map<string, THREE.Object3D[]>();
  private readonly kindOf = new WeakMap<THREE.Object3D, string>();
  private _created = 0;

  register(kind: string, factory: VisualFactory): void {
    if (this.factories.has(kind)) throw new Error(`Visual "${kind}" registered twice`);
    this.factories.set(kind, factory);
    this.free.set(kind, []);
  }

  has(kind: string): boolean {
    return this.factories.has(kind);
  }

  /** A visual of this kind (reused if one is free), or null if the kind isn't registered. */
  acquire(kind: string): THREE.Object3D | null {
    const reused = this.free.get(kind)?.pop();
    if (reused) return reused;
    const make = this.factories.get(kind);
    if (!make) return null;
    const obj = make();
    this.kindOf.set(obj, kind);
    this._created++;
    return obj;
  }

  /** Returns a visual for reuse. It's removed from the scene; the caller must not keep using it. */
  release(obj: THREE.Object3D): void {
    const kind = this.kindOf.get(obj);
    if (kind === undefined) throw new Error('release() of an object this pool did not create');
    obj.removeFromParent();
    this.free.get(kind)?.push(obj);
  }

  /** Builds visuals ahead of time so the first spawns don't hitch. */
  prewarm(kind: string, count: number): void {
    const made: THREE.Object3D[] = [];
    for (let i = 0; i < count; i++) {
      const obj = this.acquire(kind);
      if (obj) made.push(obj);
    }
    for (const obj of made) this.release(obj);
  }

  /** Visuals ever built, and how many are waiting for reuse. */
  get stats(): { created: number; free: number } {
    let free = 0;
    for (const list of this.free.values()) free += list.length;
    return { created: this._created, free };
  }

  /** Frees the GPU resources of every pooled (not in-use) visual. */
  dispose(): void {
    for (const list of this.free.values()) for (const obj of list.splice(0)) disposeObject(obj);
  }
}
