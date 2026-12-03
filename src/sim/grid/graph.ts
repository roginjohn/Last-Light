/** A grid as a graph (B46): nodes (substations and zones) and lines between them. */
export interface GridGraph {
  /** Source substations (fed from outside the map). */
  sources: readonly string[];
  /** Substations; a broken one carries nothing. */
  substations: readonly string[];
  lines: readonly { id: string; from: string; to: string }[];
}

/**
 * The nodes that have power (B46): from every repaired source, across repaired lines, through
 * repaired substations and any zone (zones pass power on). A broken substation is dark and stops it.
 */
export function poweredNodes(g: GridGraph, fixed: ReadonlySet<string>, up: ReadonlySet<string>): Set<string> {
  const subs = new Set(g.substations);
  const works = (n: string) => !subs.has(n) || fixed.has(n);
  const lit = new Set(g.sources.filter((s) => fixed.has(s)));
  const queue = [...lit];
  for (let n = queue.pop(); n !== undefined; n = queue.pop())
    for (const l of g.lines) {
      if (!up.has(l.id)) continue;
      const other = l.from === n ? l.to : l.to === n ? l.from : null;
      if (other === null || lit.has(other) || !works(other)) continue;
      lit.add(other);
      queue.push(other);
    }
  return lit;
}
