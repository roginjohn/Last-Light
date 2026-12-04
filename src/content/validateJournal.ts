import type { Balance, MapDef, Structure } from './schemas';
import { ROLES } from './schemas/survivors';

interface Issue {
  file: string;
  where: string;
  message: string;
}

/**
 * The journal and challenges (B53), checked per played map (Pinewood's balance, and each overlay over it):
 * - entries and sets have unique ids; every entry's kit is a kit of the played map; a clue names a stash;
 * - the note kinds are real lootable kinds;
 * - a set's decor is a structure whose `set` is that set; a structure's `set` is a set on some map;
 * - stashes give real items and lie on the map;
 * - the logbook's ids are unique; a story is written for a real role;
 * - each challenge kind has more in its pool than are picked a week (so picks can vary), and gives a cosmetic;
 * - a vehicle paint marked as a cosmetic names a paint cosmetic.
 */
export function checkJournal(
  j: Balance['journal'] | undefined,
  known: {
    items: ReadonlySet<string>;
    lootables: ReadonlySet<string>;
    structures: readonly Structure[];
    /** Every set id on any map (a structure's `set` may be another map's). */
    allSets: ReadonlySet<string>;
    played: MapDef | undefined;
    paints: readonly { id: string; cosmetic?: string | undefined }[];
  },
  issues: Issue[],
): void {
  if (!j) return;
  const file = 'balance/journal.json';
  const push = (where: string, message: string) => void issues.push({ file, where, message });
  j.kinds.forEach((k, i) => void (known.lootables.has(k) || push(`.kinds[${i}]`, `unknown lootable kind "${k}"`)));
  const kits = new Set(known.played?.kits.map((k) => k.id) ?? []);
  const stashes = new Set(j.stashes.map((s) => s.id));
  const sets = new Set<string>();
  const entries = new Set<string>();
  const byId = new Map(known.structures.map((s) => [s.id, s]));
  j.sets.forEach((s, i) => {
    const at = `.sets[${i}]`;
    if (sets.has(s.id)) push(`${at}.id`, `duplicate set "${s.id}"`);
    sets.add(s.id);
    const decor = byId.get(s.reward.decor);
    if (!decor) push(`${at}.reward.decor`, `unknown structure "${s.reward.decor}"`);
    else if (decor.set !== s.id) push(`${at}.reward.decor`, `"${decor.id}" must name this set in its "set"`);
    s.entries.forEach((e, k) => {
      const ea = `${at}.entries[${k}]`;
      if (entries.has(e.id)) push(`${ea}.id`, `duplicate entry "${e.id}"`);
      entries.add(e.id);
      if (known.played && !kits.has(e.kit)) push(`${ea}.kit`, `"${e.kit}" is not a kit of map "${known.played.id}"`);
      if (e.clue && !stashes.has(e.clue)) push(`${ea}.clue`, `unknown stash "${e.clue}"`);
    });
  });
  const clued = new Set(j.sets.flatMap((s) => s.entries.flatMap((e) => (e.clue ? [e.clue] : []))));
  j.stashes.forEach((s, i) => {
    const at = `.stashes[${i}]`;
    if (!clued.has(s.id)) push(at, `no entry is a clue to stash "${s.id}"`);
    s.items.forEach((it, k) => void (known.items.has(it.item) || push(`${at}.items[${k}].item`, `unknown item "${it.item}"`)));
    const m = known.played;
    if (m && (s.x < m.origin.x || s.z < m.origin.z || s.x > m.origin.x + m.cols * m.tileSize || s.z > m.origin.z + m.rows * m.tileSize))
      push(at, 'the stash is off the map');
  });
  const logs = new Set<string>();
  j.logbook.forEach((l, i) => {
    if (logs.has(l.id)) push(`.logbook[${i}].id`, `duplicate logbook line "${l.id}"`);
    logs.add(l.id);
  });
  for (const role of Object.keys(j.stories))
    if (!(ROLES as readonly string[]).includes(role)) push(`.stories.${role}`, `unknown survivor role "${role}"`);
  const cosmetics = new Map(j.cosmetics.map((c) => [c.id, c]));
  if (cosmetics.size !== j.cosmetics.length) push('.cosmetics', 'duplicate cosmetic ids');
  j.cosmetics.forEach((c, i) => {
    if ((c.slot === 'paint') !== (c.shape === 'paint')) push(`.cosmetics[${i}].shape`, 'a paint cosmetic is shaped "paint", and only it');
    if (c.slot === 'scout' && c.shape !== 'bandana') push(`.cosmetics[${i}].shape`, 'Scout wears a bandana');
    if (c.slot === 'paint' && !known.paints.some((p) => p.cosmetic === c.id))
      push(`.cosmetics[${i}]`, `no vehicle paint is unlocked by "${c.id}"`);
  });
  known.paints.forEach((p) => {
    if (p.cosmetic && cosmetics.get(p.cosmetic)?.slot !== 'paint')
      issues.push({
        file: 'balance/vehicles.json',
        where: `.looks.paints.${p.id}.cosmetic`,
        message: `"${p.cosmetic}" is not a paint cosmetic`,
      });
  });
  const ch = j.challenges;
  const challengeIds = new Set<string>();
  ch.pool.forEach((c, i) => {
    if (challengeIds.has(c.id)) push(`.challenges.pool[${i}].id`, `duplicate challenge "${c.id}"`);
    challengeIds.add(c.id);
    if (!cosmetics.has(c.reward)) push(`.challenges.pool[${i}].reward`, `unknown cosmetic "${c.reward}"`);
  });
  for (const kind of ['daily', 'weekly'] as const) {
    const n = ch.pool.filter((c) => c.kind === kind).length;
    if (n <= ch[kind]) push(`.challenges.${kind}`, `the pool needs more than ${ch[kind]} ${kind} challenges (it has ${n})`);
  }
  for (const s of known.structures)
    if (s.set && !known.allSets.has(s.set)) issues.push({ file: 'structures', where: s.id, message: `unknown journal set "${s.set}"` });
}
