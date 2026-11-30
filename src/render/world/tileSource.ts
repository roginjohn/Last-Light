import type * as THREE from 'three';
import { BuildKit } from '../../assets';
import { packTile, unpackTile, type PackedTile } from './packTile';
import type { TileSource } from './streaming';
import type { TileJob } from './tileBuilder';
import type * as TileBuilder from './tileBuilder';

type Reply = { id: number; packed: PackedTile } | { id: number; error: string };

/**
 * Builds tiles in the tile worker (B22) and rebuilds them here from the transferred arrays. If the
 * worker can't start or fails, it falls back to building on the main thread (a hitch per tile, but
 * the world still loads).
 */
export class WorkerTileSource implements TileSource {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly jobs = new Map<number, { tile: string; resolve: (o: THREE.Object3D) => void; reject: (e: unknown) => void }>();
  private readonly kit = new BuildKit('tiles');
  private readonly grain: THREE.Texture | null;
  /** Builds done on the main thread because the worker wasn't there (tests check it stays 0). */
  inline = 0;

  constructor(private readonly job: (tile: string) => TileJob) {
    this.grain = this.kit.mat('#ffffff').map;
    try {
      this.worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<Reply>) => this.reply(e.data);
      this.worker.onerror = () => this.fallBack();
    } catch {
      this.worker = null;
    }
  }

  build(tile: string): Promise<THREE.Object3D> {
    const worker = this.worker;
    if (!worker) return this.buildHere(tile);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { tile, resolve, reject });
      worker.postMessage({ id, job: this.job(tile) });
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const j of this.jobs.values()) j.reject(new Error('tile source closed'));
    this.jobs.clear();
  }

  private reply(r: Reply): void {
    const j = this.jobs.get(r.id);
    if (!j) return;
    this.jobs.delete(r.id);
    if ('error' in r) j.reject(new Error(r.error));
    else j.resolve(unpackTile(r.packed, this.grain));
  }

  /** The worker broke: build what it had on the main thread, and everything after. */
  private fallBack(): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.jobs.values()];
    this.jobs.clear();
    for (const j of waiting) this.buildHere(j.tile).then(j.resolve, j.reject);
  }

  /** The builder for the main thread: only loaded if the worker fails (B33: it's out of the startup bundle). */
  private builder: Promise<typeof TileBuilder> | null = null;

  private buildHere(tile: string): Promise<THREE.Object3D> {
    this.builder ??= import('./tileBuilder');
    return this.builder.then(({ buildTile }) => {
      this.inline++;
      // Through pack/unpack, so the result is the same as the worker's (materials per tile, grain).
      return unpackTile(packTile(buildTile(this.job(tile), this.kit)).packed, this.grain);
    });
  }
}
