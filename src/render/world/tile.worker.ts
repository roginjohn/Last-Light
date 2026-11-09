import { packTile } from './packTile';
import { buildTile, type TileJob } from './tileBuilder';

/**
 * The tile worker (B22, BUILD_PLAN §5.5): builds and batches a tile's models off the main thread,
 * then hands the arrays over without copying. The main thread only wraps them and uploads.
 */
self.onmessage = (e: MessageEvent<{ id: number; job: TileJob }>) => {
  const { id, job } = e.data;
  try {
    const { packed, transfer } = packTile(buildTile(job));
    self.postMessage({ id, packed }, { transfer });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
