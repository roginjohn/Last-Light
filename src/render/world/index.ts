import type * as THREE from 'three';
import type { Balance } from '../../content';
import type { World } from '../../world';
import { buildBackdrop } from './backdrop';
import { TileStreamer, type StreamStats } from './streaming';
import { WorkerTileSource } from './tileSource';
import type { WaterView } from './water';

export { worldColliders, boundaryWalls } from './tileBuilder';

/**
 * The world as drawn (B22): the backdrop past the map's edge, and the map's tiles streamed in and
 * out around the camera, built in the tile worker.
 */
export class WorldModels {
  private readonly streamer: TileStreamer;
  private readonly source: WorkerTileSource;
  private readonly backdrop: THREE.Group;
  private water: WaterView | null = null;
  private last = 0;

  constructor(world: World, scene: THREE.Scene, grass: number, rules: Balance['world'], waves = true) {
    const map = world.map;
    this.source = new WorkerTileSource((tile) => ({ map: map.def, clearings: world.clearings, tile, grass }));
    this.streamer = new TileStreamer(map, this.source, scene, { load: rules.loadRadius, unload: rules.unloadRadius }, (tile, err) =>
      console.error(`tile ${tile} failed to build`, err),
    );
    this.backdrop = buildBackdrop(map, map.def.seed);
    scene.add(this.backdrop);
    // Lakes and rivers (B26) load in their own chunk just after startup.
    if (map.water.list.length > 0) void import('./water').then((m) => (this.water = m.createWater(scene, map, waves)));
  }

  /** Follows the camera's focus, and moves the water. */
  update(x: number, z: number): void {
    this.streamer.update(x, z);
    const now = performance.now() / 1000;
    if (this.last > 0) this.water?.update(Math.min(0.1, now - this.last));
    this.last = now;
  }

  ready(): Promise<void> {
    return this.streamer.ready();
  }

  get stats(): Readonly<StreamStats & { inline: number }> {
    return { ...this.streamer.stats, inline: this.source.inline };
  }

  dispose(): void {
    this.streamer.dispose();
    this.water?.dispose();
    this.backdrop.removeFromParent();
    this.backdrop.traverse((o) => {
      if ('geometry' in o) (o as THREE.Mesh).geometry.dispose();
    });
  }
}
