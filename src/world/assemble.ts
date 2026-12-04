import { Rng } from '../core/rng';
import type { KitProp, Prop, PropKind } from '../content/schemas';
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
  /** Scattered by the kit (true) or placed by hand or by the kit's template. */
  scattered: boolean;
  /** Stands in water on purpose (B33: wrecks, flooded houses). */
  wet?: boolean;
  /** Something to search at it (kit props, B31): the lootable kind and where it is. */
  loot?: { kind: string; x: number; z: number };
}

/** How much room a hand-placed prop keeps from scatter, by kind (metres from its anchor). */
const ROOM: Partial<Record<PropKind, number>> = { house: 7, shop: 8, car: 3.5, fence: 4, 'power-line': 1.5, sandbags: 2 };

/** A prop-frame offset turned into the world the way builders turn a prop (a yaw, as three.js turns objects). */
export function turn(dx: number, dz: number, rot: number): { x: number; z: number } {
  const c = Math.cos(rot),
    s = Math.sin(rot);
  return { x: dx * c + dz * s, z: -dx * s + dz * c };
}

/** Rough reach of a prop from its anchor (metres), for keeping kit props off roads, water and clearings. */
function footprint(p: Prop): number {
  const n = (k: string, d: number) => (typeof p.o[k] === 'number' ? (p.o[k] as number) : d);
  const sized = SIZED[p.kind];
  if (sized) return Math.hypot(n('w', sized[0]), n('d', sized[1])) / 2 + (p.kind === 'slab' ? 0 : 1);
  if (p.kind === 'fence' || p.kind === 'sandbags') return n('len', 4) / 2;
  if (p.kind === 'car') return 2.6;
  return REACH[p.kind] ?? (ROOM[p.kind] ?? 1.2) * 0.8;
}
/** Props sized by `w` × `d` options (their defaults). */
const SIZED: Partial<Record<PropKind, [number, number]>> = {
  house: [7, 6],
  shop: [10, 8],
  slab: [1, 1],
  clinic: [14, 10],
  barn: [10, 8],
  site: [24, 16],
};
/** Reach of the B31 places that aren't sized by options. */
const REACH: Partial<Record<PropKind, number>> = {
  'gas-canopy': 6,
  'relay-mast': 4,
  'water-tower': 3.5,
  transformer: 1.6,
  tent: 1.6,
  'picnic-table': 1.3,
  'hay-bale': 0.9,
  'road-sign': 0.6,
  'fire-pit': 0.9,
  lighthouse: 6,
  wreck: 6,
  container: 3.3,
  reeds: 0.5,
  slipway: 6,
  'boat-shed': 5.5,
};

/**
 * A tile's props from its kit's template (B31), in the map's world: each rolls its `chance` (seeded
 * by the tile), and a prop that would sit on a road, in water, in a clearing or on a hand-placed
 * prop is left out. Every tile of a kit builds a prop from the same seed, so they share one model
 * and one set of colliders.
 */
export function kitProps(map: WorldMap, tile: Tile, clear: readonly Clearing[]): Placed[] {
  const kit = map.kitOf(tile);
  if (kit.props.length === 0) return [];
  const rng = new Rng(`${map.def.seed}/${tile.id}/kit`);
  const hand = tile.def.props.map((p) => ({ x: p.x, z: p.z, r: footprint(p) }));
  const out: Placed[] = [];
  kit.props.forEach((kp: KitProp, i) => {
    const roll = rng.next(); // drawn for every prop, so one prop's chance never shifts another's
    if (roll >= kp.chance) return;
    const x = tile.minX + kp.x,
      z = tile.minZ + kp.z;
    const r = footprint(kp);
    if (map.roadDistance(x, z) < r - 0.5) return;
    // Wet props (wrecks, flooded houses) need water under them; the rest keep out of it.
    if (kp.wet ? !map.water.bodyAt(x, z) : map.water.near(x, z, r)) return;
    if (clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + r)) return;
    if (hand.some((h) => Math.hypot(x - h.x, z - h.z) < h.r + r)) return;
    const { kind, rot, scale, o } = kp; // `chance` and `wet` are rolled and checked above
    const loot = kp.loot;
    const prop = { kind, rot, scale, o };
    const at = loot ? turn(loot.dx, loot.dz, kp.rot) : null;
    out.push({
      ...prop,
      x,
      z,
      seed: `${map.def.seed}/kit/${kit.id}/${i}`,
      scattered: false,
      ...(kp.wet ? { wet: true } : {}),
      ...(loot && at ? { loot: { kind: loot.kind, x: x + at.x, z: z + at.z } } : {}),
    });
  });
  return out;
}

/** Ground kept free of scatter: sites, spawn points, home. */
export interface Clearing {
  x: number;
  z: number;
  r: number;
}

/**
 * Assembles a tile (B22, BUILD_PLAN §5.5): its hand-placed props, then each of its kit's scatter
 * rules as a Poisson-disc spread seeded by the map's seed and the tile's id, so a tile always comes
 * out the same. Scatter keeps off roads, water (B26), clearings, hand-placed props and the tile's edge (half a
 * spacing in, so neighbours never crowd each other).
 */
export function assembleTile(map: WorldMap, tile: Tile, clear: readonly Clearing[]): Placed[] {
  const seed = `${map.def.seed}/${tile.id}`;
  const out: Placed[] = [
    ...tile.def.props.map((p, i) => ({ ...p, seed: `${seed}/${i}`, scattered: false })),
    ...kitProps(map, tile, clear),
  ];
  const rng = new Rng(`${seed}/scatter`);
  const near = clear.filter((c) => c.x + c.r > tile.minX && c.x - c.r < tile.maxX && c.z + c.r > tile.minZ && c.z - c.r < tile.maxZ);
  const hand = out.map((p, i) => ({ x: p.x, z: p.z, r: i < tile.def.props.length ? (ROOM[p.kind] ?? 1.2) : footprint(p) + 1 }));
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
      // Nothing grows in the water or on its banks (B26), except wet scatter (B33: reeds), which grows only in it.
      if (rule.wet ? !map.water.bodyAt(x, z) || map.water.pierAt(x, z) : map.water.near(x, z, 1.5)) continue;
      if (near.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
      if (map.decks.near(x, z, 1.5)) continue; // not on or against a deck or its stairs (B52)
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
