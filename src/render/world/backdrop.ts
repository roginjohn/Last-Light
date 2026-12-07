import * as THREE from 'three';
import { BuildKit, pine, road } from '../../assets';
import { Rng } from '../../core/rng';
import { lineEnds } from '../../core/roadLine';
import type { WorldMap } from '../../world';
import { bakeStatic } from '../staticBatch';

/** How far the backdrop reaches past the map's edge, metres. */
const REACH = 90;

/**
 * What's seen past the map's edge (B22): flat ground, the roads running on out, and a band of pines
 * hugging the edge (with gaps where roads leave). Nothing out here is solid: invisible walls on the
 * map's edge keep everyone in, and the barriers in `edges.ts` (B64) show where. Built once, batched,
 * on the main thread.
 */
export function buildBackdrop(map: WorldMap, seed: string): THREE.Group {
  const k = new BuildKit(`${seed}/backdrop`);
  const g = new THREE.Group();
  const { minX, minZ, maxX, maxZ } = map.bounds;
  const ground = new THREE.MeshStandardMaterial({ color: '#7A9553', flatShading: true, roughness: 0.95 });
  // Strips around the map, a tile's length at a time (none under it, so they never poke through the
  // terrain). Where the sea meets that stretch of edge (B33: Gull Bay), the strip is open water
  // (B64: per stretch, so the woods along the north no longer look out on the bay).
  const sea = new THREE.MeshStandardMaterial({ color: '#4E7E96', roughness: 0.35 });
  const strip = (x0: number, z0: number, x1: number, z1: number, wet: boolean) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), wet ? sea : ground);
    m.position.set((x0 + x1) / 2, wet ? -0.35 : 0, (z0 + z1) / 2);
    m.receiveShadow = true;
    g.add(m);
  };
  const size = map.def.tileSize;
  const wet = (x: number, z: number) => map.water.bodyAt(x, z)?.kind === 'sea';
  for (let a = minX; a < maxX; a += size) {
    const lo = a === minX ? minX - REACH : a,
      hi = a + size >= maxX ? maxX + REACH : a + size;
    strip(lo, minZ - REACH, hi, minZ, wet(a + size / 2, minZ + 1));
    strip(lo, maxZ, hi, maxZ + REACH, wet(a + size / 2, maxZ - 1));
  }
  for (let a = minZ; a < maxZ; a += size) {
    strip(minX - REACH, a, minX, a + size, wet(minX + 1, a + size / 2));
    strip(maxX, a, maxX + REACH, a + size, wet(maxX - 1, a + size / 2));
  }

  // Roads that reach the edge carry on out, along their last leg (B64: any road, straight or not).
  const exits: { x: number; z: number; half: number }[] = [];
  map.def.roads.forEach((r, i) => {
    for (const [end, prev] of lineEnds(map.lines[i] ?? [])) {
      const onX = Math.abs(end.x - minX) < 0.01 || Math.abs(end.x - maxX) < 0.01;
      if (!onX && Math.abs(end.z - minZ) >= 0.01 && Math.abs(end.z - maxZ) >= 0.01) continue;
      const dx = Math.sign(Math.round(end.x - prev.x)),
        dz = Math.sign(Math.round(end.z - prev.z));
      const mx = end.x + (dx * REACH) / 2,
        mz = end.z + (dz * REACH) / 2;
      g.add(dx !== 0 ? road(k, mx, end.z, REACH, r.width, 'x') : road(k, end.x, mz, REACH, r.width, 'z'));
      exits.push({ x: end.x, z: end.z, half: r.width / 2 + 3 });
    }
  });

  // A tree line 2–14 m past the edge.
  const rng = new Rng(`${seed}/treeline`);
  const onRoad = (x: number, z: number) =>
    exits.some((e) =>
      Math.abs(e.x - minX) < 0.01 || Math.abs(e.x - maxX) < 0.01 ? Math.abs(z - e.z) < e.half : Math.abs(x - e.x) < e.half,
    );
  // Baked a tile's length at a time (B31): the full map's tree line is over 2 km long, and as one
  // mesh it would be drawn whole whenever any of it was in view.
  const perimeter = 2 * (maxX - minX + (maxZ - minZ));
  const chunks = new Map<number, THREE.Group>();
  for (let d = 0; d < perimeter; d += rng.range(3.5, 6)) {
    const out = rng.range(2, 14);
    const [x, z] = edgePoint(map, d, out);
    if (onRoad(x, z) || map.water.bodyAt(x - Math.sign(x - (minX + maxX) / 2) * out, z) !== null) continue; // no pines in the sea
    const key = Math.floor(d / map.def.tileSize);
    let chunk = chunks.get(key);
    if (!chunk) chunks.set(key, (chunk = new THREE.Group()));
    chunk.add(pine(k, x, z, rng.range(1.1, 1.7)));
  }
  const out = new THREE.Group();
  out.name = 'backdrop';
  out.add(bakeStatic(g, { coarse: true }));
  for (const chunk of chunks.values()) out.add(bakeStatic(chunk, { coarse: true }));
  return out;
}

/** A point `out` metres outside the map's edge, `d` metres along its perimeter (clockwise from the north-west corner). */
function edgePoint(map: WorldMap, d: number, out: number): [number, number] {
  const { minX, minZ, maxX, maxZ } = map.bounds;
  const w = maxX - minX,
    h = maxZ - minZ;
  if (d < w) return [minX + d, minZ - out];
  if (d < w + h) return [maxX + out, minZ + d - w];
  if (d < 2 * w + h) return [maxX - (d - w - h), maxZ + out];
  return [minX - out, maxZ - (d - 2 * w - h)];
}
