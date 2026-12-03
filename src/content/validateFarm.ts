import type { Balance, Item, Structure } from './schemas';

/** Farming (B28, B42): every plot is a structure of kind "bed"; the scarecrow and sprinkler are structures; the can, compost, seeds and harvests are real items. */
export function checkFarmingBalance(
  f: Balance['farming'] | undefined,
  c: { items: readonly Item[]; structures: readonly Structure[] },
  issues: { file: string; where: string; message: string }[],
): void {
  if (!f) return;
  const file = 'balance/farming.json';
  const item = (where: string, id: string) =>
    c.items.some((i) => i.id === id) || issues.push({ file, where, message: `unknown item "${id}"` });
  const structure = (id: string) => c.structures.find((s) => s.id === id);
  f.plots.forEach((p, i) => {
    if (structure(p.structure)?.kind !== 'bed')
      issues.push({ file, where: `.plots[${i}].structure`, message: `"${p.structure}" is not a structure of kind "bed"` });
  });
  for (const [where, id] of [
    ['.crows.scarecrow', f.crows.scarecrow],
    ['.sprinkler.structure', f.sprinkler.structure],
  ] as const)
    if (!structure(id)) issues.push({ file, where, message: `unknown structure "${id}"` });
  item('.soil.compost', f.soil.compost);
  item('.can.empty', f.can.empty);
  item('.can.full', f.can.full);
  f.crops.forEach((cr, i) => {
    item(`.crops[${i}].seed`, cr.seed);
    item(`.crops[${i}].item`, cr.item);
  });
}

/**
 * Fishing (B27, B43): bait, lures, rods and catches are real items (rods count as the rod tool); junk
 * names real loot tables; a lure-only species needs a lure to exist, a bottle needs lore to reveal.
 */
export function checkFishingBalance(
  f: Balance['fishing'] | undefined,
  c: { items: readonly Item[]; loot: readonly string[] },
  issues: { file: string; where: string; message: string }[],
): void {
  if (!f) return;
  const file = 'balance/fishing.json';
  const item = (id: string) => c.items.find((i) => i.id === id);
  const need = (where: string, id: string) => item(id) || issues.push({ file, where, message: `unknown item "${id}"` });
  f.bait.forEach((b, i) => need(`.bait[${i}]`, b));
  f.lures.forEach((b, i) => need(`.lures[${i}]`, b));
  f.rods.forEach((r, i) => {
    const it = item(r.item);
    if (!it) need(`.rods[${i}].item`, r.item);
    else if (it.tool && it.tool !== 'rod')
      issues.push({ file, where: `.rods[${i}].item`, message: `"${r.item}" is a ${it.tool}, not a rod` });
  });
  f.species.forEach((s, i) => {
    need(`.species[${i}].item`, s.item);
    if (s.lure && !f.lures.length) issues.push({ file, where: `.species[${i}].lure`, message: 'a lure-only species, but no lures' });
  });
  f.junkTable.forEach((j, i) => {
    if (!c.loot.includes(j.loot)) issues.push({ file, where: `.junkTable[${i}].loot`, message: `unknown loot table "${j.loot}"` });
    if (j.lore && !f.lore.length) issues.push({ file, where: `.junkTable[${i}].lore`, message: 'a bottle, but no lore to find' });
  });
}

/** Hazards (B44): the pieces that burn, the rod and the spark are structures; water, masks, filters, the tank's item and the jacket are items. */
export function checkHazardsBalance(
  h: Balance['hazards'] | undefined,
  c: { items: readonly Item[]; structures: readonly Structure[] },
  issues: { file: string; where: string; message: string }[],
): void {
  if (!h) return;
  const file = 'balance/hazards.json';
  const item = (where: string, id: string) =>
    c.items.some((i) => i.id === id) || issues.push({ file, where, message: `unknown item "${id}"` });
  const piece = (where: string, id: string) =>
    c.structures.some((s) => s.id === id) || issues.push({ file, where, message: `unknown structure "${id}"` });
  h.fire.burns.forEach((id, i) => piece(`.fire.burns[${i}]`, id));
  piece('.lightning.rod', h.lightning.rod);
  piece('.fire.spark.structure', h.fire.spark.structure);
  h.fire.water.forEach((id, i) => item(`.fire.water[${i}]`, id));
  for (const [k, to] of Object.entries(h.fire.empty)) {
    item(`.fire.empty.${k}`, k);
    item(`.fire.empty.${k}`, to);
  }
  item('.toxic.mask', h.toxic.mask);
  item('.toxic.filter', h.toxic.filter);
  item('.tank.item', h.tank.item);
  item('.warmth.jacket', h.warmth.jacket);
}
