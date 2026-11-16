import type { Content } from '../content';
import { assembleTile, type Clearing, type Placed } from './assemble';
import { WorldMap, type Tile } from './map';

export { WorldMap, type Tile } from './map';
export type { Placed, Clearing } from './assemble';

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

/**
 * Where each site of the played street is, in content order: its tile, and its index among that
 * tile's sites. Saves key site state this way (tile deltas, B22), so adding sites to one tile never
 * shifts another tile's saved state.
 */
export function siteSlots(content: Content): { tile: string; i: number }[] {
  const map = new WorldMap(content.maps.get(content.balance.world.map));
  const seen = new Map<string, number>();
  return content.sites.get(content.balance.scavenge.site).lootables.map((l) => {
    const tile = map.tileAt(l.x, l.z)?.id ?? 'off-map';
    const i = seen.get(tile) ?? 0;
    seen.set(tile, i + 1);
    return { tile, i };
  });
}

/** Ground scatter must leave free: every site, every base's home and spawn points, and where supply crates land (B25). */
function clearingsOf(content: Content): Clearing[] {
  const out: Clearing[] = [];
  for (const s of content.sites.all) for (const l of s.lootables) out.push({ x: l.x, z: l.z, r: SITE_ROOM });
  for (const b of content.bases.all) {
    out.push({ x: b.home.x, z: b.home.z, r: BASE_ROOM });
    for (const p of b.spawnPoints) out.push({ x: p.x, z: p.z, r: p.radius + SITE_ROOM });
  }
  for (const d of content.balance.radio.drop.sites) out.push({ x: d.x, z: d.z, r: SITE_ROOM + 1 });
  return out;
}
