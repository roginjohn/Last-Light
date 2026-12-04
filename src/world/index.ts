import type { Content } from '../content';
import type { MapDef } from '../content/schemas';
import type { BoxCollider } from '../sim/collision';
import { assembleTile, kitProps, type Clearing, type Placed } from './assemble';
import { WorldMap, type Tile } from './map';

export { WorldMap, type Tile } from './map';
export type { Placed, Clearing } from './assemble';
export { turn } from './assemble';

/** Room kept around what play needs reachable: sites, spawn points and the base (metres). */
const SITE_ROOM = 2.2;
const BASE_ROOM = 13;

/**
 * The open world (B22): the played map and each tile's assembled props. Pure data; the renderer
 * builds models from it and the game builds colliders from it.
 */
export class World {
  readonly map: WorldMap;
  readonly clearings: readonly Clearing[];
  private readonly props = new Map<string, Placed[]>();

  constructor(content: Content, mapId = content.balance.world.map) {
    this.map = new WorldMap(content.maps.get(mapId));
    this.clearings = clearingsOf(content);
  }

  /** A tile's props, hand-placed then scattered (assembled once, then cached). */
  propsOf(t: Tile): readonly Placed[] {
    let list = this.props.get(t.id);
    if (!list) this.props.set(t.id, (list = assembleTile(this.map, t, this.clearings)));
    return list;
  }
}

/** A place to search on the map (B31): the street's hand-placed sites, then those kit props bring, tile by tile. */
export interface WorldSite {
  kind: string;
  x: number;
  z: number;
  model?: string | undefined;
  scale?: number | undefined;
  fixed: { item: string; count: number }[];
  /** Its tile, and its index among that tile's sites (saves key site state this way, B22). */
  tile: string;
  i: number;
}

const sitesByContent = new WeakMap<Content, WorldSite[]>();

/**
 * Every site of the played map (B31), in a fixed order: the street's sites in content order first
 * (so saves from before B31 keep their indices), then each tile's kit sites. Saves key site state by
 * tile and index within the tile (tile deltas, B22), so adding sites to one tile never shifts another
 * tile's saved state.
 */
export function worldSites(content: Content): readonly WorldSite[] {
  const cached = sitesByContent.get(content);
  if (cached) return cached;
  const map = new WorldMap(content.maps.get(content.balance.world.map));
  const seen = new Map<string, number>();
  const slot = (x: number, z: number) => {
    const tile = map.tileAt(x, z)?.id ?? 'off-map';
    const i = seen.get(tile) ?? 0;
    seen.set(tile, i + 1);
    return { tile, i };
  };
  const out: WorldSite[] = content.sites.get(content.balance.scavenge.site).lootables.map((l) => ({ ...l, ...slot(l.x, l.z) }));
  const clear = clearingsOf(content);
  for (const t of map.tiles)
    for (const p of kitProps(map, t, clear))
      if (p.loot) out.push({ kind: p.loot.kind, x: p.loot.x, z: p.loot.z, fixed: [], ...slot(p.loot.x, p.loot.z) });
  sitesByContent.set(content, out);
  return out;
}

/** Where each site is: its tile and its index among that tile's sites (see `worldSites`). */
export function siteSlots(content: Content): { tile: string; i: number }[] {
  return worldSites(content).map(({ tile, i }) => ({ tile, i }));
}

/** The danger ring a point is in (B31): the first ring reaching it from home, else the last; calm if the map has none. */
export function dangerAt(
  def: MapDef,
  home: { x: number; z: number },
  x: number,
  z: number,
): { loot: number; roamers: number; runners: number; crawlers: number; screamers: number } {
  const d = Math.hypot(x - home.x, z - home.z);
  const ring = def.danger.find((r) => d <= r.r) ?? def.danger[def.danger.length - 1];
  return ring
    ? { loot: ring.loot, roamers: ring.roamers, runners: ring.runners, crawlers: ring.crawlers, screamers: ring.screamers }
    : { loot: 1, roamers: 0, runners: 0, crawlers: 0, screamers: 0 };
}

/**
 * Ground scatter must leave free: the played map's street sites, its base's home and spawn points, and
 * where supply crates land (B25). Only the played map's (B52): another map's base is somewhere else.
 */
function clearingsOf(content: Content): Clearing[] {
  const out: Clearing[] = [];
  const site = content.balance.scavenge.site;
  const night = content.balance.world.night;
  const base = content.nights.has(night) ? content.nights.get(night).base : null;
  for (const s of content.sites.all) if (s.id === site) for (const l of s.lootables) out.push({ x: l.x, z: l.z, r: SITE_ROOM });
  for (const b of content.bases.all) {
    if (base && b.id !== base) continue;
    out.push({ x: b.home.x, z: b.home.z, r: BASE_ROOM });
    for (const p of b.spawnPoints) out.push({ x: p.x, z: p.z, r: p.radius + SITE_ROOM });
  }
  for (const d of content.balance.radio.drop.sites) out.push({ x: d.x, z: d.z, r: SITE_ROOM + 1 });
  return out;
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
