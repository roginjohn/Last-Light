import type { Balance, Item, MapDef } from './schemas';

type Issue = { file: string; where: string; message: string };

/**
 * Horde Tides (B47): each lure's item exists and is used as that lure; the charge is used as one;
 * costs name real items; every bridge is a pier on the played map that crosses water along its
 * length; lookouts stand on the map.
 */
export function checkTidesBalance(t: Balance['tides'] | undefined, items: readonly Item[], map: MapDef | undefined, issues: Issue[]): void {
  if (!t) return;
  const file = 'balance/tides.json';
  const byId = new Map(items.map((i) => [i.id, i]));
  const used = (where: string, id: string, as: string) => {
    const item = byId.get(id);
    if (!item) issues.push({ file, where, message: `unknown item "${id}"` });
    else if (item.use?.tide !== as) issues.push({ file, where, message: `item "${id}" isn't used as a ${as}` });
  };
  for (const kind of ['firework', 'radio', 'pile'] as const) used(`.lures.${kind}.item`, t.lures[kind].item, kind);
  used('.charge.item', t.charge.item, 'charge');
  const costs = [
    ['.lures.alarm.cost', t.lures.alarm.cost],
    ['.rebuild.cost', t.rebuild.cost],
  ] as const;
  for (const [where, cost] of costs)
    cost.forEach((c, i) => {
      if (!byId.has(c.item)) issues.push({ file, where: `${where}[${i}].item`, message: `unknown item "${c.item}"` });
    });
  if (!map) return;
  const piers = map.water.piers;
  t.bridges.forEach((b, i) => {
    const p = piers.find((x) => x.id === b.id);
    if (!p) issues.push({ file, where: `.bridges[${i}].id`, message: `no pier "${b.id}" on map "${map.id}"` });
    else if (p.len < 12) issues.push({ file, where: `.bridges[${i}].id`, message: `pier "${b.id}" is too short to bridge a river` });
  });
  const minX = map.origin.x,
    minZ = map.origin.z,
    maxX = minX + map.cols * map.tileSize,
    maxZ = minZ + map.rows * map.tileSize;
  t.lookouts.forEach((l, i) => {
    if (l.x < minX || l.x > maxX || l.z < minZ || l.z > maxZ)
      issues.push({ file, where: `.lookouts[${i}]`, message: `lookout "${l.id}" is off the map` });
  });
}
