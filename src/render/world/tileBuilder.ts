import * as THREE from 'three';
import { BuildKit, grassField, road, terrain } from '../../assets';
import type { MapDef } from '../../content/schemas';
import type { BoxCollider } from '../../sim/collision';
import { assembleTile, type Clearing, type Placed } from '../../world/assemble';
import { WorldMap, type Tile } from '../../world/map';
import type { World } from '../../world';
import { extractColliders } from '../colliders';
import { bakeStatic } from '../staticBatch';
import { buildProp } from './kitProps';

/** Everything a tile build needs, as plain data (it crosses to the tile worker). */
export interface TileJob {
  map: MapDef;
  clearings: readonly Clearing[];
  tile: string;
  /** The quality tier's grass density (0 = none). */
  grass: number;
}

/** Gives every geometry under `root` back (props built only for their footprints). */
function dropGeometry(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}

/**
 * Each prop's colliders, in `propsOf` order (B22). The sim's colliders come from these at boot,
 * built here on the main thread from the same seeds the worker draws with, so the sim never waits
 * on (or depends on) streaming.
 */
export function tileColliders(k: BuildKit, props: readonly Placed[]): BoxCollider[][] {
  return props.map((p) => {
    const o = buildProp(k, p);
    const boxes = extractColliders(o);
    dropGeometry(o);
    return boxes;
  });
}

/** Every tile's colliders, tile by tile (the sim adds them in this order). */
export function worldColliders(world: World): BoxCollider[] {
  const k = new BuildKit('world-colliders');
  return world.map.tiles.flatMap((t) => tileColliders(k, world.propsOf(t)).flat());
}

/** The four invisible walls around the map, `thickness` metres thick, just outside it. */
export function boundaryWalls(world: World, thickness = 2): BoxCollider[] {
  const { minX, minZ, maxX, maxZ } = world.map.bounds;
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2,
    hx = (maxX - minX) / 2 + thickness,
    hz = (maxZ - minZ) / 2 + thickness,
    t = thickness / 2;
  return [
    { x: cx, z: minZ - t, hw: hx, hd: t, rot: 0 },
    { x: cx, z: maxZ + t, hw: hx, hd: t, rot: 0 },
    { x: minX - t, z: cz, hw: t, hd: hz, rot: 0 },
    { x: maxX + t, z: cz, hw: t, hd: hz, rot: 0 },
  ];
}

const inside = (b: BoxCollider, x: number, z: number, pad: number): boolean => {
  const dx = x - b.x,
    dz = z - b.z,
    c = Math.cos(b.rot),
    s = Math.sin(b.rot);
  return Math.abs(c * dx - s * dz) <= b.hw + pad && Math.abs(s * dx + c * dz) <= b.hd + pad;
};

/** Enterable buildings' floors (B30: the roof's footprint) and bare ground (yards, paths), so grass keeps off them. */
function rooms(o: THREE.Object3D): BoxCollider[] {
  const out: BoxCollider[] = [];
  o.updateMatrixWorld(true);
  o.traverse((c) => {
    const f = (c.userData.cutaway ?? c.userData.noGrass) as { hw: number; hd: number } | undefined;
    if (!f) return;
    const e = c.matrixWorld.elements;
    out.push({ x: e[12] ?? 0, z: e[14] ?? 0, hw: f.hw, hd: f.hd, rot: Math.atan2(e[8] ?? 0, e[10] ?? 1) });
  });
  return out;
}

/**
 * Builds a tile's models (B22): its terrain patch from the map's height, the road pieces in it,
 * its props set on the ground, and grass kept off roads and footprints; then batched by surface
 * (`bakeStatic`). Runs in the tile worker, or on the main thread where workers can't.
 */
export function buildTile(job: TileJob, kit?: BuildKit): THREE.Group {
  const map = new WorldMap(job.map);
  const t: Tile = map.byId(job.tile);
  const k = kit ?? new BuildKit(job.map.seed);
  const g = new THREE.Group();
  const size = job.map.tileSize;
  k.reseed(`${job.map.seed}/${t.id}/ground`);
  g.add(
    terrain(k, {
      size,
      segments: job.map.heightmap - 1,
      height: (x, z) => map.height(x, z),
      center: { x: t.minX + size / 2, z: t.minZ + size / 2 },
    }),
  );
  map.roadsIn(t).forEach((r, i) => {
    k.reseed(`${job.map.seed}/${t.id}/road${i}`);
    g.add(road(k, r.x, r.z, r.len, r.width, r.axis));
  });
  const boxes: BoxCollider[] = [];
  for (const p of assembleTile(map, t, job.clearings)) {
    const o = buildProp(k, p);
    boxes.push(...extractColliders(o), ...rooms(o));
    o.position.y += map.heightAt(p.x, p.z);
    g.add(o);
  }
  const density = (map.kitOf(t).grass / 100) * size * size * job.grass;
  if (density >= 1) {
    k.reseed(`${job.map.seed}/${t.id}/grass`);
    g.add(
      grassField(k, [t.minX, t.minZ, t.maxX, t.maxZ], Math.round(density), {
        height: map.heightAt,
        avoid: (x, z) => map.roadDistance(x, z) < 0.4 || map.depthAt(x, z) > 0.05 || boxes.some((b) => inside(b, x, z, 0.25)),
      }),
    );
  }
  const baked = bakeStatic(g, { coarse: true });
  baked.name = `tile:${t.id}`;
  return baked;
}
