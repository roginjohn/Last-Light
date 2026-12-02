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
