import { centreLine } from '../../core/roadLine';
import type { Content } from '../../content';
import { mapTiles } from '../../content/assemble';
import type { MapBase, MapPin } from '../../ui/map/types';

/** Meadow green: the map's default ground. */
const MEADOW = '#CFDDAA';
/** Map colours by kit (B32, mockup 05's flat look); anything else is meadow green. */
const COLOURS: Record<string, string> = {
  forest: '#9DB97A',
  meadow: '#CFDDAA',
  field: '#C4D79F',
  street: '#D8C6A6',
  outskirts: '#D3C7A5',
  town: '#DCC6A2',
  'town-centre': '#D2B28A',
  highway: '#C9C8BC',
  'gas-stop': '#DDB78C',
  clinic: '#D9ABA2',
  farm: '#DCC88E',
  farmland: '#E2D19A',
  quarry: '#CBC3B3',
  campground: '#B9D39A',
  'mast-site': '#BCD0A4',
  substation: '#C4CABE',
  sea: '#8DB8D6',
  beach: '#E3D7AE',
  wrecks: '#8DB8D6',
  marsh: '#A9BE8E',
  lowtown: '#B9C4B8',
  police: '#C9C2D2',
  'water-plant': '#B4CBD0',
};
/** Kits that are places worth a pin (the rest are just ground). */
const PLACES = new Set([
  'town-centre',
  'gas-stop',
  'clinic',
  'farm',
  'quarry',
  'campground',
  'substation',
  'wrecks',
  'marsh',
  'lowtown',
  'police',
  'water-plant',
]);

/** The map's fixed shapes, built once from content (B32): tiles with place names and colours, roads, water, pins. */
export function mapBase(content: Content, home: { x: number; z: number }): MapBase {
  const def = content.maps.get(content.balance.world.map);
  const kits = new Map(def.kits.map((k) => [k.id, k]));
  const tiles: MapBase['tiles'] = new Array(def.cols * def.rows).fill(null).map(() => ({ name: '', color: MEADOW }));
  const pins: MapPin[] = [{ id: 'home', name: 'Home', kind: 'home', x: home.x, z: home.z }];
  for (const t of mapTiles(def)) {
    const kit = kits.get(t.kit);
    tiles[t.row * def.cols + t.col] = { name: kit?.name ?? '', color: COLOURS[t.kit] ?? MEADOW };
    if (kit?.name && PLACES.has(t.kit))
      pins.push({
        id: t.id,
        name: kit.name,
        kind: 'place',
        x: def.origin.x + (t.col + 0.5) * def.tileSize,
        z: def.origin.z + (t.row + 0.5) * def.tileSize,
      });
  }
  for (const l of def.landmarks) pins.push({ id: l.id, name: l.name, kind: l.kind, x: l.x, z: l.z });
  return {
    cols: def.cols,
    rows: def.rows,
    size: def.tileSize,
    origin: def.origin,
    tiles,
    roads: def.roads.map((r) => ({ points: centreLine(r), width: r.width })),
    rivers: def.water.rivers.map((r) => ({ points: r.points, width: r.width })),
    lakes: def.water.lakes.map(({ x, z, rx, rz, rot, islands }) => ({ x, z, rx, rz, rot, islands })),
    regions: def.water.regions.map((r) => ({ points: r.points, islands: r.islands.map((i) => ({ points: i.points })) })),
    pins,
    home,
  };
}
