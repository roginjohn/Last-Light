import * as THREE from 'three';
import type { Tile, WorldMap } from '../../world';

/** Where tile models come from: the tile worker in the game, a fake in tests. */
export interface TileSource {
  build(tile: string): Promise<THREE.Object3D>;
  dispose(): void;
}

export interface StreamStats {
  /** Tiles in the scene, and builds in flight. */
  loaded: number;
  pending: number;
  /** Tiles added and disposed since the start. */
  loads: number;
  unloads: number;
  /** The tile the camera is over ("" off the map). */
  tile: string;
}

/**
 * Gives back a tile's GPU resources: geometries, materials and instance buffers. Textures are left
 * alone: the only one is the shared surface grain.
 */
function disposeTile(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const m = o.material as THREE.Material | THREE.Material[];
    for (const mat of Array.isArray(m) ? m : [m]) mat.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}

const chebyshev = (t: Tile, col: number, row: number): number => Math.max(Math.abs(t.col - col), Math.abs(t.row - row));

/**
 * Streams map tiles around the camera (B22, BUILD_PLAN §5.5): tiles within `load` grid steps of the
 * camera's tile are built (nearest first) and added; tiles `unload` or more steps away are removed
 * and disposed. The gap between the two keeps a tile on the edge from loading and unloading over and
 * over. A build that lands after its tile fell out of range is disposed at once.
 */
export class TileStreamer {
  readonly stats: StreamStats = { loaded: 0, pending: 0, loads: 0, unloads: 0, tile: '' };
  private readonly live = new Map<string, THREE.Object3D>();
  private readonly pending = new Set<string>();
  private col = NaN;
  private row = NaN;
  private closed = false;
  private waiters: (() => void)[] = [];

  constructor(
    private readonly map: WorldMap,
    private readonly source: TileSource,
    private readonly parent: THREE.Object3D,
    private readonly radius: { load: number; unload: number },
    private readonly onError: (tile: string, err: unknown) => void = () => {},
  ) {}

  /** Follows a world point (the camera's focus). Cheap when it stays in the same tile. */
  update(x: number, z: number): void {
    const { minX, minZ, maxX, maxZ } = this.map.bounds;
    // Off the map, stream around the nearest tile.
    const c = this.map.cellOf(Math.min(maxX - 0.01, Math.max(minX, x)), Math.min(maxZ - 0.01, Math.max(minZ, z)));
    this.stats.tile = this.map.tileAt(x, z)?.id ?? '';
    if (c.col === this.col && c.row === this.row) return;
    [this.col, this.row] = [c.col, c.row];
    for (const [id, obj] of this.live) {
      if (chebyshev(this.map.byId(id), c.col, c.row) < this.radius.unload) continue;
      this.live.delete(id);
      obj.removeFromParent();
      disposeTile(obj);
      this.stats.unloads++;
    }
    const want = this.map.ring(c.col, c.row, this.radius.load).sort((a, b) => chebyshev(a, c.col, c.row) - chebyshev(b, c.col, c.row));
    for (const t of want) if (!this.live.has(t.id) && !this.pending.has(t.id)) this.request(t);
    this.count();
  }

  /** Resolves once every tile in range is in the scene (boot waits on this, so the first frame isn't bare). */
  ready(): Promise<void> {
    if (this.pending.size === 0) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** The tiles in the scene now. */
  tiles(): IterableIterator<THREE.Object3D> {
    return this.live.values();
  }

  /** Whether a tile is in the scene now. */
  has(tile: string): boolean {
    return this.live.has(tile);
  }

  dispose(): void {
    this.closed = true;
    for (const obj of this.live.values()) {
      obj.removeFromParent();
      disposeTile(obj);
    }
    this.live.clear();
    this.source.dispose();
    this.settle();
  }

  private request(t: Tile): void {
    this.pending.add(t.id);
    this.source.build(t.id).then(
      (obj) => {
        this.pending.delete(t.id);
        if (this.closed || chebyshev(t, this.col, this.row) >= this.radius.unload) disposeTile(obj);
        else {
          this.live.set(t.id, obj);
          this.parent.add(obj);
          this.stats.loads++;
        }
        this.settle();
      },
      (err: unknown) => {
        this.pending.delete(t.id);
        this.onError(t.id, err);
        this.settle();
      },
    );
  }

  private count(): void {
    this.stats.loaded = this.live.size;
    this.stats.pending = this.pending.size;
  }

  private settle(): void {
    this.count();
    if (this.pending.size > 0) return;
    for (const w of this.waiters.splice(0)) w();
  }
}
