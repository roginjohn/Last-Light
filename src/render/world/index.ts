import type * as THREE from 'three';
import type { Balance } from '../../content';
import type { World } from '../../world';
import { buildBackdrop } from './backdrop';
import { TileStreamer, type StreamStats } from './streaming';
import { WorkerTileSource } from './tileSource';

export { worldColliders, boundaryWalls } from './tileBuilder';

/**
 * The world as drawn (B22): the backdrop past the map's edge, and the map's tiles streamed in and
 * out around the camera, built in the tile worker.
 */
export class WorldModels {
  private readonly streamer: TileStreamer;
  private readonly source: WorkerTileSource;
  private readonly backdrop: THREE.Group;

  constructor(world: World, scene: THREE.Scene, grass: number, rules: Balance['world']) {
    const map = world.map;
    this.source = new WorkerTileSource((tile) => ({ map: map.def, clearings: world.clearings, tile, grass }));
    this.streamer = new TileStreamer(map, this.source, scene, { load: rules.loadRadius, unload: rules.unloadRadius }, (tile, err) =>
      console.error(`tile ${tile} failed to build`, err),
    );
    this.backdrop = buildBackdrop(map, map.def.seed);
    scene.add(this.backdrop);
  }

  /** Follows the camera's focus. */
  update(x: number, z: number): void {
    this.streamer.update(x, z);
  }

  ready(): Promise<void> {
    return this.streamer.ready();
  }

  get stats(): Readonly<StreamStats & { inline: number }> {
    return { ...this.streamer.stats, inline: this.source.inline };
  }

  dispose(): void {
    this.streamer.dispose();
    this.backdrop.removeFromParent();
    this.backdrop.traverse((o) => {
      if ('geometry' in o) (o as THREE.Mesh).geometry.dispose();
    });
  }
}
