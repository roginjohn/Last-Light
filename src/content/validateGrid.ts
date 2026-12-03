import type { Balance } from './schemas';

type Issue = { file: string; where: string; message: string };

/**
 * Rekindle the Grid (B46): ids are unique across substations and zones; lines join known nodes;
 * services sit in a known zone and give a real item; yard lights stand in their zone; repairs cost real items; one zone is home;
 * a source feeds it all once every line is up (the graph is connected).
 */
export function checkGridBalance(g: Balance['grid'] | undefined, items: ReadonlySet<string>, issues: Issue[]): void {
  if (!g) return;
  const file = 'balance/grid.json';
  const nodes = new Set<string>();
  for (const [where, list] of [
    ['substations', g.substations],
    ['zones', g.zones],
  ] as const)
    list.forEach((n, i) => {
      if (nodes.has(n.id)) issues.push({ file, where: `.${where}[${i}].id`, message: `duplicate node "${n.id}"` });
      nodes.add(n.id);
    });
  g.lines.forEach((l, i) => {
    for (const end of ['from', 'to'] as const)
      if (!nodes.has(l[end])) issues.push({ file, where: `.lines[${i}].${end}`, message: `unknown node "${l[end]}"` });
  });
  const zones = new Set(g.zones.map((z) => z.id));
  g.services.forEach((s, i) => {
    if (!zones.has(s.zone)) issues.push({ file, where: `.services[${i}].zone`, message: `unknown zone "${s.zone}"` });
    if (!items.has(s.item)) issues.push({ file, where: `.services[${i}].item`, message: `unknown item "${s.item}"` });
  });
  for (const kind of ['substation', 'line'] as const)
    g.repair[kind].cost.forEach((c, i) => {
      if (!items.has(c.item)) issues.push({ file, where: `.repair.${kind}.cost[${i}]`, message: `unknown item "${c.item}"` });
    });
  g.zones.forEach((z, i) =>
    z.lights.forEach((l, j) => {
      const [x0, z0, x1, z1] = z.area;
      if (l.x < x0 || l.x > x1 || l.z < z0 || l.z > z1)
        issues.push({ file, where: `.zones[${i}].lights[${j}]`, message: 'a yard light stands outside its zone' });
    }),
  );
  if (g.zones.filter((z) => z.home).length !== 1) issues.push({ file, where: '.zones', message: 'exactly one zone is home' });
  const lit = new Set(g.substations.filter((s) => s.source).map((s) => s.id));
  if (lit.size === 0) issues.push({ file, where: '.substations', message: 'no source substation: nothing can ever be lit' });
  for (let grew = true; grew;) {
    grew = false;
    for (const l of g.lines)
      for (const [a, b] of [
        [l.from, l.to],
        [l.to, l.from],
      ] as const)
        if (lit.has(a) && !lit.has(b)) [grew] = [true, lit.add(b)];
  }
  for (const n of nodes)
    if (!lit.has(n)) issues.push({ file, where: '.lines', message: `"${n}" can never be lit: no line reaches it from a source` });
}
