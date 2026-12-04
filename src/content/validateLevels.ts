import type { Balance, Structure } from './schemas';

interface Issue {
  file: string;
  where: string;
  message: string;
}

/**
 * Base levels (B51): one entry per level, in order from 1; every cost is real items; every need and
 * limit names a real tech or structure; a structure's `level` is one that exists; the beds, the
 * watchtower and the med station are real structures; a level never shrinks the area or the wall cap.
 */
export function checkLevels(
  l: Balance['levels'] | undefined,
  known: { items: ReadonlySet<string>; tech: ReadonlySet<string>; structures: readonly Structure[] },
  issues: Issue[],
): void {
  if (!l) return;
  const file = 'balance/levels.json';
  const ids = new Set(known.structures.map((s) => s.id));
  const structure = (id: string, where: string) => void (ids.has(id) || issues.push({ file, where, message: `unknown structure "${id}"` }));
  l.levels.forEach((lv, i) => {
    const at = `.levels[${i}]`;
    if (lv.level !== i + 1) issues.push({ file, where: `${at}.level`, message: `expected level ${i + 1}` });
    const prev = l.levels[i - 1];
    if (prev && (lv.radius < prev.radius || lv.walls < prev.walls))
      issues.push({ file, where: at, message: 'a level never shrinks the build radius or the wall cap' });
    lv.cost.forEach(
      (c, j) =>
        void (known.items.has(c.item) || issues.push({ file, where: `${at}.cost[${j}].item`, message: `unknown item "${c.item}"` })),
    );
    lv.needs.tech.forEach(
      (t, j) => void (known.tech.has(t) || issues.push({ file, where: `${at}.needs.tech[${j}]`, message: `unknown tech "${t}"` })),
    );
    lv.needs.pieces.forEach((p, j) => structure(p.structure, `${at}.needs.pieces[${j}].structure`));
    for (const id of Object.keys(lv.limits)) structure(id, `${at}.limits.${id}`);
  });
  for (const id of Object.keys(l.beds)) structure(id, `.beds.${id}`);
  structure(l.watch.structure, '.watch.structure');
  structure(l.med.structure, '.med.structure');
  for (const s of known.structures)
    if (s.level && s.level > l.levels.length)
      issues.push({ file: 'structures', where: s.id, message: `level ${s.level} is past the top level (${l.levels.length})` });
}
