import type * as THREE from 'three';
import type { Balance } from '../../content';
import type { World } from '../../world';
import { buildBackdrop } from './backdrop';
import { Cutaways } from './cutaway';
import { ditherAll, setDitherTarget } from '../dither';
import { TileStreamer, type StreamStats } from './streaming';
import { WorkerTileSource } from './tileSource';
import type { WaterView } from './water';

/**
 * The world as drawn (B22): the backdrop past the map's edge, and the map's tiles streamed in and
 * out around the camera, built in the tile worker.
 */
export class WorldModels {
  private readonly streamer: TileStreamer;
  private readonly source: WorkerTileSource;
  private readonly backdrop: THREE.Group;
  private water: WaterView | null = null;
  private edges: THREE.Group | null = null;
  private disposed = false;
  private last = 0;
  private readonly cutaways = new Cutaways();
  private seen = -1;

  constructor(world: World, scene: THREE.Scene, grass: number, rules: Balance['world'], waves = true) {
    const map = world.map;
    this.source = new WorkerTileSource((tile) => ({ map: map.def, clearings: world.clearings, tile, grass }));
    this.streamer = new TileStreamer(map, this.source, scene, { load: rules.loadRadius, unload: rules.unloadRadius }, (tile, err) =>
      console.error(`tile ${tile} failed to build`, err),
    );
    this.backdrop = buildBackdrop(map, map.def.seed);
    scene.add(this.backdrop);
    // The barriers along the map's edge (B64) and the lakes and rivers (B26) load in their own
    // chunks just after startup.
    void import('./edges').then((m) => {
      if (this.disposed) return;
      this.edges = m.buildEdges(map, map.def.seed);
      scene.add(this.edges);
    });
    if (map.water.list.length > 0) void import('./water').then((m) => (this.water = m.createWater(scene, map, waves)));
  }

  /**
   * Follows the camera's focus (Rook, standing at height y): streams tiles, hides the roof he's
   * under and sees through what stands between him and the camera (B30), moves the water.
   */
  update(x: number, z: number, y = 0): void {
    this.streamer.update(x, z);
    const churn = this.streamer.stats.loads + this.streamer.stats.unloads;
    if (churn !== this.seen) {
      this.seen = churn;
      this.cutaways.rescan(this.streamer.tiles());
      for (const t of this.streamer.tiles()) ditherAll(t);
    }
    this.cutaways.update(x, z);
    setDitherTarget(x, y, z);
    const now = performance.now() / 1000;
    if (this.last > 0) this.water?.update(Math.min(0.1, now - this.last));
    this.last = now;
  }

  ready(): Promise<void> {
    return this.streamer.ready();
  }

  get stats(): Readonly<StreamStats & { inline: number; roofsHidden: number }> {
    return { ...this.streamer.stats, inline: this.source.inline, roofsHidden: this.cutaways.count };
  }

  dispose(): void {
    this.disposed = true;
    this.streamer.dispose();
    this.water?.dispose();
    for (const g of [this.backdrop, this.edges]) {
      g?.removeFromParent();
      g?.traverse((o) => {
        if ('geometry' in o) (o as THREE.Mesh).geometry.dispose();
      });
    }
  }
}
