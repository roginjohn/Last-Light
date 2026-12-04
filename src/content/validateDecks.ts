import type { MapDef } from './schemas';

type At = (where: string, message: string) => void;
type Rect = { x0: number; z0: number; x1: number; z1: number };

const overlap = (a: Rect, b: Rect, pad = 0): boolean => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.z0 < b.z1 + pad && b.z0 < a.z1 + pad;

/** A stair's strip (same layout as `world/decks`). */
function stairRect(d: MapDef['decks'][number], s: MapDef['decks'][number]['stairs'][number]): Rect {
  const hw = s.width / 2;
  if (s.side === 'n') return { x0: d.x + s.at - hw, x1: d.x + s.at + hw, z0: d.z - d.d / 2 - s.len, z1: d.z - d.d / 2 };
  if (s.side === 's') return { x0: d.x + s.at - hw, x1: d.x + s.at + hw, z0: d.z + d.d / 2, z1: d.z + d.d / 2 + s.len };
  if (s.side === 'w') return { x0: d.x - d.w / 2 - s.len, x1: d.x - d.w / 2, z0: d.z + s.at - hw, z1: d.z + s.at + hw };
  return { x0: d.x + d.w / 2, x1: d.x + d.w / 2 + s.len, z0: d.z + s.at - hw, z1: d.z + s.at + hw };
}

/**
 * Decks and ziplines (B52): ids are unique; decks and their stairs lie on the map and clear of each
 * other; each deck has a way up (a stair) that fits its side and isn't steeper than 45°; a zipline
 * starts up on a deck and ends at least 2 m lower, within a sane length.
 */
export function checkDecks(m: MapDef, at: At): void {
  const bounds: Rect = { x0: m.origin.x, z0: m.origin.z, x1: m.origin.x + m.cols * m.tileSize, z1: m.origin.z + m.rows * m.tileSize };
  const inside = (r: Rect) => r.x0 >= bounds.x0 && r.x1 <= bounds.x1 && r.z0 >= bounds.z0 && r.z1 <= bounds.z1;
  const ids = new Set<string>();
  const rects: { where: string; deck: string; r: Rect }[] = [];
  m.decks.forEach((d, i) => {
    const where = `.decks[${i}]`;
    if (ids.has(d.id)) at(`${where}.id`, `duplicate deck id "${d.id}"`);
    ids.add(d.id);
    const r = { x0: d.x - d.w / 2, x1: d.x + d.w / 2, z0: d.z - d.d / 2, z1: d.z + d.d / 2 };
    if (!inside(r)) at(where, `deck "${d.id}" runs off the map`);
    if (d.stairs.length === 0) at(`${where}.stairs`, `deck "${d.id}" has no way up`);
    rects.push({ where, deck: d.id, r });
    d.stairs.forEach((s, si) => {
      const sw = `${where}.stairs[${si}]`;
      const half = (s.side === 'n' || s.side === 's' ? d.w : d.d) / 2;
      if (Math.abs(s.at) + s.width / 2 > half - 0.3) at(sw, `the stair doesn't fit on side ${s.side}`);
      if (d.h / s.len > 1) at(`${sw}.len`, `too steep: ${d.h} m up over ${s.len} m`);
      const sr = stairRect(d, s);
      if (!inside(sr)) at(sw, 'the stair runs off the map');
      d.stairs.forEach((o, oi) => {
        if (oi > si && o.side === s.side && overlap(sr, stairRect(d, o))) at(sw, `overlaps stair ${oi}`);
      });
      rects.push({ where: sw, deck: d.id, r: sr });
    });
  });
  rects.forEach((a, ai) =>
    rects.forEach((b, bi) => {
      if (bi > ai && a.deck !== b.deck && overlap(a.r, b.r, 0.5)) at(a.where, `too close to ${b.where} (keep 0.5 m between)`);
    }),
  );
  checkZiplines(m, bounds, at);
}

const onMap = (b: Rect, p: { x: number; z: number }): boolean => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;

/** Ziplines start up on a deck and end at least 2 m lower, 8 to 120 m away, on the map. */
function checkZiplines(m: MapDef, bounds: Rect, at: At): void {
  const deckAt = (x: number, z: number) => m.decks.find((d) => Math.abs(x - d.x) <= d.w / 2 && Math.abs(z - d.z) <= d.d / 2);
  const lines = new Set<string>();
  m.ziplines.forEach((l, i) => {
    const where = `.ziplines[${i}]`;
    if (lines.has(l.id)) at(`${where}.id`, `duplicate zipline id "${l.id}"`);
    lines.add(l.id);
    const top = deckAt(l.from.x, l.from.z);
    if (!top) at(`${where}.from`, `zipline "${l.id}" must start up on a deck`);
    const drop = (top?.h ?? 0) - (deckAt(l.to.x, l.to.z)?.h ?? 0);
    if (top && drop < 2) at(where, `zipline "${l.id}" drops only ${drop} m (at least 2)`);
    const len = Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z);
    if (len < 8 || len > 120) at(where, `zipline "${l.id}" is ${Math.round(len)} m long (8 to 120)`);
    if (![l.from, l.to].every((p) => onMap(bounds, p))) at(where, 'off the map');
  });
}
