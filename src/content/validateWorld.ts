import { centreLine, isStraight } from '../core/roadLine';
import { mapTiles } from './assemble';
import type { MapDef } from './schemas';
import { checkDecks } from './validateDecks';

interface Entry<T> {
  file: string;
  index: number;
  entry: T;
}
interface Issue {
  file: string;
  where: string;
  message: string;
}

/**
 * Map checks that need no models (B22): the tile grid is complete, home and kits exist, every
 * hand-placed prop's anchor lies inside its own tile, and roads stay on the map. Footprints, road
 * lanes and reachability need the built props: `world/validate.ts` checks those in the tests.
 */
export function checkMaps(maps: readonly Entry<MapDef>[], world: unknown, issues: Issue[]): void {
  const played = (world as { map?: string } | undefined)?.map;
  if (played && !maps.some((m) => m.entry.id === played))
    issues.push({ file: 'balance/world.json', where: '.map', message: `unknown map "${played}"` });
  for (const { file, index, entry: m } of maps) {
    const at = (where: string, message: string) => issues.push({ file, where: `[${index}]${where}`, message });
    const kits = new Set(m.kits.map((k) => k.id));
    const ids = new Set<string>();
    const cells = new Set<string>();
    const hand = m.tiles.length;
    mapTiles(m).forEach((t, ti) => {
      const where = ti < hand ? `.tiles[${ti}]` : `.layout[${t.row}][${t.col}]`;
      if (ids.has(t.id)) at(`${where}.id`, `duplicate tile id "${t.id}"`);
      ids.add(t.id);
      if (t.col >= m.cols || t.row >= m.rows) at(where, `tile (${t.col}, ${t.row}) is outside the ${m.cols}×${m.rows} grid`);
      const cell = `${t.col},${t.row}`;
      if (cells.has(cell)) at(where, `two tiles at (${cell})`);
      cells.add(cell);
      if (!kits.has(t.kit)) at(`${where}.kit`, `unknown kit "${t.kit}"`);
      const x0 = m.origin.x + t.col * m.tileSize,
        z0 = m.origin.z + t.row * m.tileSize;
      t.props.forEach((p, pi) => {
        if (p.x < x0 || p.x >= x0 + m.tileSize || p.z < z0 || p.z >= z0 + m.tileSize)
          at(`${where}.props[${pi}]`, `a ${p.kind} at (${p.x}, ${p.z}) is outside its tile "${t.id}"`);
      });
    });
    if (cells.size < m.cols * m.rows) at('.tiles', `the grid has ${m.cols * m.rows} cells but only ${cells.size} tiles`);
    checkLayout(m, kits, at);
    checkDecks(m, at);
    if (!ids.has(m.home)) at('.home', `unknown tile "${m.home}"`);
    const [x0, z0, x1, z1] = [m.origin.x, m.origin.z, m.origin.x + m.cols * m.tileSize, m.origin.z + m.rows * m.tileSize];
    m.roads.forEach((r, ri) => {
      // A straight road's sides must be on the map too; a path's centre line must be (B64).
      const [hx, hz] = !isStraight(r) ? [0, 0] : r.axis === 'x' ? [0, r.width / 2] : [r.width / 2, 0];
      if (centreLine(r).some((p) => p.x - hx < x0 - 1e-6 || p.x + hx > x1 + 1e-6 || p.z - hz < z0 - 1e-6 || p.z + hz > z1 + 1e-6))
        at(`.roads[${ri}]`, 'the road runs off the map');
    });
  }
}

/** The layout fits the grid and names known kits; landmarks lie on the map (B31). */
function checkLayout(m: MapDef, kits: ReadonlySet<string>, at: (where: string, message: string) => void): void {
  if (m.layout.length > m.rows) at('.layout', `${m.layout.length} rows on a ${m.rows}-row grid`);
  m.layout.forEach((line, row) => {
    if (line.length > m.cols) at(`.layout[${row}]`, `${line.length} columns on a ${m.cols}-column grid`);
    [...line].forEach((ch, col) => {
      if (ch !== '-' && !m.legend[ch]) at(`.layout[${row}][${col}]`, `"${ch}" isn't in the legend`);
    });
  });
  for (const [ch, kit] of Object.entries(m.legend)) if (!kits.has(kit)) at(`.legend.${ch}`, `unknown kit "${kit}"`);
  const [x1, z1] = [m.origin.x + m.cols * m.tileSize, m.origin.z + m.rows * m.tileSize];
  m.landmarks.forEach((l, i) => {
    if (l.x < m.origin.x || l.x >= x1 || l.z < m.origin.z || l.z >= z1) at(`.landmarks[${i}]`, `${l.id} is off the map`);
  });
  m.danger.forEach((d, i) => {
    if (i > 0 && d.r <= (m.danger[i - 1]?.r ?? 0)) at(`.danger[${i}]`, 'rings must grow outward');
  });
  m.kits.forEach((k, ki) =>
    k.props.forEach((p, pi) => {
      if (p.x < 0 || p.x >= m.tileSize || p.z < 0 || p.z >= m.tileSize)
        at(`.kits[${ki}].props[${pi}]`, `a ${p.kind} at (${p.x}, ${p.z}) is outside the tile`);
    }),
  );
}
