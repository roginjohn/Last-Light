import type { Balance, Item } from './schemas';

interface Issue {
  file: string;
  where: string;
  message: string;
}

/**
 * The shipyard (B49): its outpost, vehicle, launch and tech are real; every cost is real items; each
 * stage's parts go in slots of the vehicle that they fit, no slot twice, and the stages fill every
 * required slot (the last one launches a vehicle that goes).
 */
export function checkShipyard(
  y: Balance['shipyard'] | undefined,
  b: { vehicles: Balance['vehicles']; outposts: Balance['outposts'] | undefined },
  items: readonly Item[],
  tech: ReadonlySet<string>,
  issues: Issue[],
): void {
  if (!y) return;
  const file = 'balance/shipyard.json';
  const byId = new Map(items.map((i) => [i.id, i]));
  if (!b.outposts?.spots.some((s) => s.id === y.outpost))
    issues.push({ file, where: '.outpost', message: `unknown outpost "${y.outpost}"` });
  if (!b.vehicles.water.launches.some((l) => l.id === y.launch))
    issues.push({ file, where: '.launch', message: `unknown launch "${y.launch}"` });
  if (!tech.has(y.tech)) issues.push({ file, where: '.tech', message: `unknown tech "${y.tech}"` });
  const def = b.vehicles.vehicles.find((x) => x.id === y.vehicle);
  if (!def) return void issues.push({ file, where: '.vehicle', message: `unknown vehicle "${y.vehicle}"` });
  const filled = new Set<string>();
  y.stages.forEach((st, i) => {
    st.cost.forEach((c, j) => {
      if (!byId.has(c.item)) issues.push({ file, where: `.stages[${i}].cost[${j}].item`, message: `unknown item "${c.item}"` });
    });
    for (const [slot, item] of Object.entries(st.parts)) {
      const where = `.stages[${i}].parts.${slot}`;
      const s = def.slots.find((x) => x.id === slot);
      const part = byId.get(item)?.part;
      if (!s) issues.push({ file, where, message: `${def.id} has no slot "${slot}"` });
      else if (!part || part.kind !== s.kind || !part.fits.includes(def.id))
        issues.push({ file, where, message: `"${item}" isn't a ${s.kind} part that fits ${def.id}` });
      if (filled.has(slot)) issues.push({ file, where, message: `slot "${slot}" is filled twice` });
      filled.add(slot);
    }
  });
  for (const s of def.slots)
    if (s.required && !filled.has(s.id))
      issues.push({ file, where: '.stages', message: `no stage fills ${def.id}'s required slot "${s.id}"` });
}
