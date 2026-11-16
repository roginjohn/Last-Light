import { Rng } from '../core/rng';
import type { Prop, PropKind } from '../content/schemas';
import type { Tile, WorldMap } from './map';

/** A prop ready to build: its place, and the seed its builder draws details from. */
export interface Placed {
  kind: PropKind;
  x: number;
  z: number;
  rot: number;
  scale: number;
  o: Prop['o'];
  /** Seeds the builder, so the same prop is built the same everywhere (colliders here, models in the worker). */
  seed: string;
  /** Scattered by the kit (true) or placed by hand. */
  scattered: boolean;
}

/** Ground kept free of scatter: sites, spawn points, home. */
export interface Clearing {
  x: number;
  z: number;
  r: number;
}

/** How much room a hand-placed prop keeps from scatter, by kind (metres from its anchor). */
const ROOM: Partial<Record<PropKind, number>> = { house: 7, shop: 8, car: 3.5, fence: 4, 'power-line': 1.5, sandbags: 2 };

/**
 * Assembles a tile (B22, BUILD_PLAN §5.5): its hand-placed props, then each of its kit's scatter
 * rules as a Poisson-disc spread seeded by the map's seed and the tile's id, so a tile always comes
 * out the same. Scatter keeps off roads, water (B26), clearings, hand-placed props and the tile's edge (half a
 * spacing in, so neighbours never crowd each other).
 */
export function assembleTile(map: WorldMap, tile: Tile, clear: readonly Clearing[]): Placed[] {
  const seed = `${map.def.seed}/${tile.id}`;
  const out: Placed[] = tile.def.props.map((p, i) => ({ ...p, seed: `${seed}/${i}`, scattered: false }));
  const rng = new Rng(`${seed}/scatter`);
  const near = clear.filter((c) => c.x + c.r > tile.minX && c.x - c.r < tile.maxX && c.z + c.r > tile.minZ && c.z - c.r < tile.maxZ);
  const hand = out.map((p) => ({ x: p.x, z: p.z, r: ROOM[p.kind] ?? 1.2 }));
  map.kitOf(tile).scatter.forEach((rule, ri) => {
    const [ax0, az0, ax1, az1] = rule.area ?? [0, 0, map.def.tileSize, map.def.tileSize];
    const inset = rule.spacing / 2;
    const x0 = tile.minX + Math.max(ax0, inset),
      z0 = tile.minZ + Math.max(az0, inset),
      x1 = tile.minX + Math.min(ax1, map.def.tileSize - inset),
      z1 = tile.minZ + Math.min(az1, map.def.tileSize - inset);
    const total = rule.kinds.reduce((n, k) => n + k.weight, 0);
    const placed = out.filter((p) => p.scattered);
    let n = 0;
    for (let tries = 0; tries < rule.max * 30 && n < rule.max; tries++) {
      const x = rng.range(x0, x1),
        z = rng.range(z0, z1);
      if (map.roadDistance(x, z) < rule.roadMargin) continue;
      if (map.water.near(x, z, 1.5)) continue; // nothing grows in the water or on its banks (B26)
      if (near.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      if (hand.some((h) => Math.hypot(x - h.x, z - h.z) < h.r)) continue;
      if (placed.some((p) => Math.hypot(x - p.x, z - p.z) < rule.spacing)) continue;
      let pick = rng.next() * total;
      const kind = (rule.kinds.find((k) => (pick -= k.weight) < 0) ?? rule.kinds[rule.kinds.length - 1])?.kind;
      if (!kind) break;
      const p: Placed = {
        kind,
        x,
        z,
        rot: rng.range(0, Math.PI * 2),
        scale: rng.range(rule.scale[0], rule.scale[1]),
        o: {},
        seed: `${seed}/s${ri}.${n}`,
        scattered: true,
      };
      out.push(p);
      placed.push(p);
      n++;
    }
  });
  return out;
}
