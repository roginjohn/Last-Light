import * as v from 'valibot';
import { assembleContent, type Content, type ContentData } from './assemble';
import { checkCrafting, checkProgression } from './validateCrafting';
import { checkMaps } from './validateWorld';
import { checkFarmingBalance, checkFishingBalance, checkHazardsBalance } from './validateFarm';
import { checkGridBalance } from './validateGrid';
import { checkTidesBalance } from './validateTides';
import { checkJournal } from './validateJournal';
import { checkLevels } from './validateLevels';
import { checkShipyard } from './validateShipyard';
import { checkSitesBalance } from './validateSites';
import { checkOutposts, checkSurvivors, checkTrader, checkVehicles, neverSold } from './validateVehicles';
import {
  BALANCE_SCHEMAS,
  BaseSchema,
  LootableSchema,
  MapSchema,
  NightSchema,
  SiteSchema,
  StructureSchema,
  RecipeSchema,
  TechSchema,
  PerkSchema,
  ItemSchema,
  LootTableSchema,
  SpawnGroupSchema,
  WeaponSchema,
  ZombieSchema,
  type Balance,
  type Item,
  OverlaySchema,
  type Overlay,
} from './schemas';
import { checkOverlays } from './validateOverlay';

export interface ContentIssue {
  /** File relative to `src/content/`, e.g. "items/basic.json". */
  file: string;
  /** Where in the file, e.g. "[2].stack". Empty for whole-file problems. */
  where: string;
  message: string;
}

/** Collections: each JSON file in the folder is an array of entries. */
const COLLECTIONS = {
  items: ItemSchema,
  weapons: WeaponSchema,
  zombies: ZombieSchema,
  loot: LootTableSchema,
  spawns: SpawnGroupSchema,
  bases: BaseSchema,
  nights: NightSchema,
  lootables: LootableSchema,
  sites: SiteSchema,
  structures: StructureSchema,
  recipes: RecipeSchema,
  tech: TechSchema,
  skills: PerkSchema,
  maps: MapSchema,
} as const;
type CollectionName = keyof typeof COLLECTIONS;
type Collected = { [K in CollectionName]: { file: string; index: number; entry: v.InferOutput<(typeof COLLECTIONS)[K]> }[] };

/**
 * Validates raw content files (path relative to `src/content/` → parsed JSON) and builds the
 * registries. Returns every problem found rather than stopping at the first, so one CI run shows
 * them all. `content` is null when there are issues.
 */
export function parseContent(files: Readonly<Record<string, unknown>>): { content: ContentData | null; issues: ContentIssue[] } {
  const issues: ContentIssue[] = [];
  const collected: Collected = {
    items: [],
    weapons: [],
    zombies: [],
    loot: [],
    spawns: [],
    bases: [],
    nights: [],
    lootables: [],
    sites: [],
    structures: [],
    recipes: [],
    tech: [],
    skills: [],
    maps: [],
  };
  const balance: Partial<Record<string, unknown>> = {};
  const overlays: { file: string; overlay: Overlay }[] = [];

  for (const file of Object.keys(files).sort()) {
    const [folder, name, ...rest] = file.split('/');
    const data = files[file];
    if (!name || rest.length > 0 || !name.endsWith('.json')) {
      issues.push({ file, where: '', message: 'content files must be <folder>/<name>.json' });
    } else if (folder === 'balance') {
      const section = name.slice(0, -'.json'.length);
      const schema = (BALANCE_SCHEMAS as Record<string, v.GenericSchema>)[section];
      if (!schema) issues.push({ file, where: '', message: `unknown balance section "${section}" (add it to BALANCE_SCHEMAS)` });
      else balance[section] = parseInto(schema, data, file, '', issues);
    } else if (folder === 'overlays') {
      const overlay = parseInto(OverlaySchema, data, file, '', issues);
      if (overlay) overlays.push({ file, overlay });
    } else if (folder && folder in COLLECTIONS) {
      collect(folder as CollectionName, data, file, collected, issues);
    } else {
      issues.push({ file, where: '', message: `unknown content folder "${folder ?? ''}"` });
    }
  }
  for (const [section, schema] of Object.entries(BALANCE_SCHEMAS)) {
    if (!(section in balance) && schema.type !== 'optional')
      issues.push({ file: `balance/${section}.json`, where: '', message: 'missing balance file' });
  }
  for (const name of Object.keys(collected) as CollectionName[]) checkUniqueIds(name, collected, issues);
  checkReferences(collected, issues);
  checkBalanceReferences(balance, collected, issues);
  checkCrafting(
    collected,
    new Map(collected.items.map((e) => [e.entry.id, e.entry])),
    (balance.crafting as Balance['crafting'] | undefined)?.known,
    issues,
  );
  checkProgression(collected, issues);
  checkMaps(collected.maps, balance.world, issues);
  checkVehicles(balance.vehicles as Balance['vehicles'] | undefined, collected, issues);
  const setIds = (j: unknown) => ((j as { sets?: { id: string }[] } | null | undefined)?.sets ?? []).map((x) => x.id);
  const allSets = new Set([...setIds(balance.journal), ...overlays.flatMap((o) => setIds(o.overlay.balance.journal))]);
  checkWorldBalance(balance, collected, issues, allSets);
  const maps = checkOverlays(
    overlays,
    balance,
    collected,
    (merged, found) => {
      checkBalanceReferences(merged, collected, found);
      checkWorldBalance(merged, collected, found, allSets);
    },
    (schema, data, file, where) => parseInto(schema, data, file, where, issues),
    issues,
  );
  // Stable sort: grouped by file, in the order each check found them.
  if (issues.length > 0) return { content: null, issues: issues.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)) };
  const entries = Object.fromEntries(
    (Object.keys(collected) as CollectionName[]).map((k) => [k, collected[k].map((c) => c.entry)]),
  ) as unknown as ContentData['entries'];
  return { content: { entries, balance: balance as Balance, overlays: maps }, issues };
}

/** Validates and builds the registries (tests and tools; the game gets pre-validated data from the build). */
export function buildContent(files: Readonly<Record<string, unknown>>): { content: Content | null; issues: ContentIssue[] } {
  const r = parseContent(files);
  return { content: r.content && assembleContent(r.content), issues: r.issues };
}

export function formatIssues(issues: readonly ContentIssue[]): string {
  return issues.map((i) => `  content/${i.file}${i.where ? ` ${i.where}` : ''}: ${i.message}`).join('\n');
}

function parseInto<T extends v.GenericSchema>(
  schema: T,
  data: unknown,
  file: string,
  prefix: string,
  issues: ContentIssue[],
): v.InferOutput<T> | undefined {
  const r = v.safeParse(schema, data);
  if (r.success) return r.output;
  for (const issue of r.issues) {
    const path = v.getDotPath(issue);
    issues.push({ file, where: prefix + (path ? `.${path}` : ''), message: issue.message });
  }
  return undefined;
}

function collect(name: CollectionName, data: unknown, file: string, out: Collected, issues: ContentIssue[]): void {
  if (!Array.isArray(data)) {
    issues.push({ file, where: '', message: 'expected a JSON array of entries' });
    return;
  }
  const schema: v.GenericSchema = COLLECTIONS[name];
  data.forEach((raw, index) => {
    const entry = parseInto(schema, raw, file, `[${index}]`, issues);
    if (entry) (out[name] as { file: string; index: number; entry: unknown }[]).push({ file, index, entry });
  });
}

function checkUniqueIds(name: CollectionName, collected: Collected, issues: ContentIssue[]): void {
  const seen = new Map<string, string>();
  for (const { file, index, entry } of collected[name]) {
    const first = seen.get(entry.id);
    if (first) issues.push({ file, where: `[${index}].id`, message: `duplicate ${name} id "${entry.id}" (first defined in ${first})` });
    else seen.set(entry.id, file);
  }
}

function checkBalanceReferences(balance: Partial<Record<string, unknown>>, c: Collected, issues: ContentIssue[]): void {
  const startWeapon = (balance.player as { startWeapon?: string } | undefined)?.startWeapon;
  if (startWeapon && !c.weapons.some((w) => w.entry.id === startWeapon))
    issues.push({ file: 'balance/player.json', where: '.startWeapon', message: `unknown weapon "${startWeapon}"` });
  const inv = balance.inventory as Balance['inventory'] | undefined;
  if (inv) checkInventoryStart(inv, c, issues);
  const itemRef = (file: string, where: string, id: string | undefined) => {
    if (id && !c.items.some((i) => i.entry.id === id)) issues.push({ file, where, message: `unknown item "${id}"` });
  };
  itemRef(
    'balance/stealth.json',
    '.flashlight.battery',
    (balance.stealth as { flashlight?: { battery?: string } } | undefined)?.flashlight?.battery,
  );
  itemRef('balance/power.json', '.fuel', (balance.power as { fuel?: string } | undefined)?.fuel);
  checkScoutBalance(balance.scout as Balance['scout'] | undefined, c, issues);
  checkRadioBalance(balance.radio as Balance['radio'] | undefined, c, issues);
  checkFishingBalance(
    balance.fishing as Balance['fishing'] | undefined,
    { items: c.items.map((x) => x.entry), loot: c.loot.map((x) => x.entry.id) },
    issues,
  );
  checkFarmingBalance(
    balance.farming as Balance['farming'] | undefined,
    { items: c.items.map((x) => x.entry), structures: c.structures.map((x) => x.entry) },
    issues,
  );
  const director = balance.director as Balance['director'] | undefined;
  if (director) {
    const zombies = new Set(c.zombies.map((z) => z.entry.id));
    const file = 'balance/director.json';
    if (!zombies.has(director.boss)) issues.push({ file, where: '.boss', message: `unknown zombie "${director.boss}"` });
    director.roster.forEach((r, i) => {
      if (!zombies.has(r.zombie)) issues.push({ file, where: `.roster[${i}].zombie`, message: `unknown zombie "${r.zombie}"` });
    });
    const more = [
      ['.armor.zombie', director.armor?.zombie],
      ['.packs.zombie', director.packs?.zombie],
      ...(director.escorts?.spawns ?? []).map((s, i) => [`.escorts.spawns[${i}].zombie`, s.zombie] as const),
    ] as const;
    for (const [where, id] of more) if (id && !zombies.has(id)) issues.push({ file, where, message: `unknown zombie "${id}"` });
  }
  const site = (balance.scavenge as { site?: string } | undefined)?.site;
  if (site && !c.sites.some((s) => s.entry.id === site))
    issues.push({ file: 'balance/scavenge.json', where: '.site', message: `unknown site "${site}"` });
}

/** Outposts (B38), survivors (B40), the trader (B41) … the journal (B53): their references, and what the trader may never sell. */
function checkWorldBalance(
  balance: Record<string, unknown>,
  collected: Collected,
  issues: ContentIssue[],
  allSets: ReadonlySet<string>,
): void {
  const itemIds = new Set(collected.items.map((i) => i.entry.id));
  checkOutposts(balance.outposts as Balance['outposts'] | undefined, itemIds, issues);
  const known = {
    items: itemIds,
    structures: new Set(collected.structures.map((x) => x.entry.id)),
    loot: new Set(collected.loot.map((x) => x.entry.id)),
  };
  checkSurvivors(balance.survivors as Balance['survivors'] | undefined, known, issues);
  const mastCost = (balance.campaign as Balance['campaign'] | undefined)?.mast.cost ?? [];
  const never = neverSold(
    collected.structures.map((x) => x.entry),
    mastCost,
  );
  checkTrader(balance.trader as Balance['trader'] | undefined, itemIds, never, issues);
  const entries = { items: collected.items.map((x) => x.entry), structures: collected.structures.map((x) => x.entry) };
  checkHazardsBalance(balance.hazards as Balance['hazards'] | undefined, entries, issues);
  const mask = (balance.roster as Balance['roster'] | undefined)?.bloater.mask;
  if (mask && !itemIds.has(mask)) issues.push({ file: 'balance/roster.json', where: '.bloater.mask', message: `unknown item "${mask}"` });
  checkGridBalance(balance.grid as Balance['grid'] | undefined, itemIds, issues);
  const played = collected.maps.find((m) => m.entry.id === (balance.world as { map?: string } | undefined)?.map)?.entry;
  checkTidesBalance(balance.tides as Balance['tides'] | undefined, entries.items, played, issues);
  const zombies = collected.zombies.map((x) => x.entry);
  checkSitesBalance(balance.sites as Balance['sites'] | undefined, entries.items, zombies, played, issues);
  const yard = { vehicles: balance.vehicles as Balance['vehicles'], outposts: balance.outposts as Balance['outposts'] | undefined };
  if (yard.vehicles)
    checkShipyard(
      balance.shipyard as Balance['shipyard'] | undefined,
      yard,
      entries.items,
      new Set(collected.tech.map((t) => t.entry.id)),
      issues,
    );
  checkLevels(
    balance.levels as Balance['levels'] | undefined,
    { items: itemIds, tech: new Set(collected.tech.map((t) => t.entry.id)), structures: entries.structures },
    issues,
  );
  checkJournal(
    balance.journal as Balance['journal'] | undefined,
    {
      items: itemIds,
      lootables: new Set(collected.lootables.map((x) => x.entry.id)),
      structures: entries.structures,
      allSets,
      played,
      paints: (balance.vehicles as Balance['vehicles'] | undefined)?.looks?.paints ?? [],
    },
    issues,
  );
}

/** Radio (B25): the bench is a structure; every drop names a real loot table; the weather has a calm default. */
function checkRadioBalance(r: Balance['radio'] | undefined, c: Collected, issues: ContentIssue[]): void {
  if (!r) return;
  const file = 'balance/radio.json';
  if (!c.structures.some((s) => s.entry.id === r.bench)) issues.push({ file, where: '.bench', message: `unknown structure "${r.bench}"` });
  r.table.forEach((t, i) => {
    if (t.kind === 'drop' && !t.loot) issues.push({ file, where: `.table[${i}].loot`, message: 'a supply drop needs a loot table' });
    if (t.loot && !c.loot.some((l) => l.entry.id === t.loot))
      issues.push({ file, where: `.table[${i}].loot`, message: `unknown loot table "${t.loot}"` });
  });
  if (r.messages.max > 1 + new Set(r.table.map((t) => t.kind)).size)
    issues.push({ file, where: '.messages.max', message: 'more messages than kinds of event (one of each a day, plus the weather)' });
}

/** Scout (B24): his fetch table exists; one bond name per level. */
function checkScoutBalance(s: Balance['scout'] | undefined, c: Collected, issues: ContentIssue[]): void {
  if (!s) return;
  const file = 'balance/scout.json';
  if (!c.loot.some((l) => l.entry.id === s.fetch.loot))
    issues.push({ file, where: '.fetch.loot', message: `unknown loot table "${s.fetch.loot}"` });
  if (s.bond.names.length !== s.bond.levels.length) issues.push({ file, where: '.bond.names', message: 'one name per bond level' });
  if (s.bond.levels.some((x, i) => i > 0 && x <= (s.bond.levels[i - 1] ?? 0)))
    issues.push({ file, where: '.bond.levels', message: 'bond levels must rise' });
}

/** Scavenging (B14): lootables use real loot tables; sites use real kinds, nodes have a model, fixed items exist and fit. */
function checkScavenge(c: Collected, items: Map<string, Item>, loot: Set<string>, issues: ContentIssue[]): void {
  for (const { file, index, entry } of c.lootables)
    if (!loot.has(entry.loot)) issues.push({ file, where: `[${index}].loot`, message: `unknown loot table "${entry.loot}"` });
  const kinds = new Map(c.lootables.map((l) => [l.entry.id, l.entry]));
  for (const { file, index, entry } of c.sites)
    entry.lootables.forEach((l, i) => {
      const where = `[${index}].lootables[${i}]`;
      const kind = kinds.get(l.kind);
      if (!kind) return issues.push({ file, where: `${where}.kind`, message: `unknown lootable "${l.kind}"` });
      if ((kind.type === 'node') !== (l.model !== undefined))
        issues.push({ file, where, message: kind.type === 'node' ? 'a node needs a "model"' : 'only nodes have a "model"' });
      if (kind.type === 'node' && l.fixed.length > 0)
        issues.push({ file, where: `${where}.fixed`, message: 'only containers have fixed items' });
      l.fixed.forEach((f, fi) => {
        const item = items.get(f.item);
        if (!item) issues.push({ file, where: `${where}.fixed[${fi}].item`, message: `unknown item "${f.item}"` });
        else if (f.count > item.stack)
          issues.push({ file, where: `${where}.fixed[${fi}].count`, message: `more than one stack of "${f.item}"` });
      });
    });
}

/** Starting inventory (B13): items exist, stacks fit, worn items go in distinct slots, quickbar ids exist. */
function checkInventoryStart(inv: Balance['inventory'], c: Collected, issues: ContentIssue[]): void {
  const items = new Map(c.items.map((e) => [e.entry.id, e.entry]));
  const file = 'balance/inventory.json';
  const stacks = (list: { item: string; count: number }[], key: string) =>
    list.forEach((s, i) => {
      const item = items.get(s.item);
      if (!item) issues.push({ file, where: `.${key}[${i}].item`, message: `unknown item "${s.item}"` });
      else if (s.count > item.stack)
        issues.push({ file, where: `.${key}[${i}].count`, message: `more than one stack of "${s.item}" (${item.stack})` });
    });
  stacks(inv.backpack, 'backpack');
  stacks(inv.stash, 'stash');
  const used = new Set<string>();
  inv.worn.forEach((id, i) => {
    const slot = items.get(id)?.equip;
    if (!slot) issues.push({ file, where: `.worn[${i}]`, message: `"${id}" isn't a wearable item` });
    else if (used.has(slot)) issues.push({ file, where: `.worn[${i}]`, message: `two items worn in the ${slot} slot` });
    else used.add(slot);
  });
  inv.quickbar.forEach((id, i) => {
    if (id && !items.has(id)) issues.push({ file, where: `.quickbar[${i}]`, message: `unknown item "${id}"` });
  });
}

/** Building (B17): costs use real items; `next` is the same kind one tier up; base walls name real structures. */
function checkStructures(c: Collected, items: Map<string, Item>, issues: ContentIssue[]): void {
  const structures = new Map(c.structures.map((s) => [s.entry.id, s.entry]));
  for (const { file, index, entry } of c.structures) {
    entry.cost.forEach((k, i) => {
      if (!items.has(k.item)) issues.push({ file, where: `[${index}].cost[${i}].item`, message: `unknown item "${k.item}"` });
    });
    if (!entry.next) continue;
    const next = structures.get(entry.next);
    if (!next) issues.push({ file, where: `[${index}].next`, message: `unknown structure "${entry.next}"` });
    else if (next.kind !== entry.kind || next.tier !== entry.tier + 1)
      issues.push({ file, where: `[${index}].next`, message: `"${entry.next}" must be a ${entry.kind} of tier ${entry.tier + 1}` });
  }
  for (const { file, index, entry } of c.bases)
    entry.walls.forEach((w, i) => {
      if (!structures.has(w.structure))
        issues.push({ file, where: `[${index}].walls[${i}].structure`, message: `unknown structure "${w.structure}"` });
    });
}

/** Weapons and weapon items must match both ways; weapons don't set `equip`. */
function checkWeaponItems(
  c: Collected,
  items: Map<string, Item>,
  weapons: Set<string>,
  issues: ContentIssue[],
  ref: (file: string, index: number, field: string, kind: string, id: string, known: { has(id: string): boolean }) => void,
): void {
  for (const { file, index, entry } of c.weapons) {
    const item = items.get(entry.id);
    if (!item) ref(file, index, 'id', 'item', entry.id, items);
    else if (item.category !== 'weapon')
      issues.push({ file, where: `[${index}].id`, message: `item "${entry.id}" has category "${item.category}", not "weapon"` });
  }
  for (const { file, index, entry } of c.items) {
    if (entry.category !== 'weapon') continue;
    if (entry.equip)
      issues.push({ file, where: `[${index}].equip`, message: `weapon "${entry.id}" is equipped by its class, not "equip"` });
    if (!weapons.has(entry.id)) issues.push({ file, where: `[${index}]`, message: `weapon item "${entry.id}" has no stats in weapons/` });
  }
  // B50: a shot's ammo is an ammo item; a mod fits weapons that exist.
  for (const { file, index, entry } of c.weapons) {
    const ammo = entry.shot?.ammo;
    if (ammo && items.get(ammo)?.category !== 'ammo')
      issues.push({ file, where: `[${index}].shot.ammo`, message: `"${ammo}" is not an ammo item` });
  }
  for (const { file, index, entry } of c.items)
    for (const id of entry.mod?.fits ?? []) if (!weapons.has(id)) ref(file, index, 'mod.fits', 'weapon', id, weapons);
}

/**
 * Grips (B63): an item that counts as a tool is held while it's used, so it needs a grip (weapons have
 * one by class). Weapons keep weapon grips; the off-hand `light` is for a worn light with a charge.
 */
function checkGrips(c: Collected, issues: ContentIssue[]): void {
  const notForWeapons = new Set(['rod', 'carry', 'light']);
  for (const { file, index, entry } of c.items) {
    const where = `[${index}].grip`;
    if (entry.category === 'weapon' && entry.grip && notForWeapons.has(entry.grip))
      issues.push({ file, where, message: `weapon "${entry.id}" can't use the "${entry.grip}" grip` });
    else if (entry.category !== 'weapon' && entry.tool && !entry.grip)
      issues.push({ file, where, message: `tool "${entry.id}" needs a grip: Rook holds it while he uses it` });
    if (entry.grip === 'light' && !(entry.equip === 'tool' && entry.charge))
      issues.push({ file, where, message: `only a worn light with a charge goes in the off hand ("light")` });
  }
}

function checkReferences(c: Collected, issues: ContentIssue[]): void {
  const ids = (k: CollectionName) => new Set(c[k].map((e) => e.entry.id));
  const items = new Map(c.items.map((e) => [e.entry.id, e.entry]));
  const weapons = ids('weapons'),
    loot = ids('loot'),
    zombies = ids('zombies');
  const ref = (file: string, index: number, field: string, kind: string, id: string, known: { has(id: string): boolean }) => {
    if (!known.has(id)) issues.push({ file, where: `[${index}].${field}`, message: `unknown ${kind} "${id}"` });
  };

  checkWeaponItems(c, items, weapons, issues, ref);
  checkGrips(c, issues);
  checkScavenge(c, items, loot, issues);
  checkStructures(c, items, issues);
  for (const { file, index, entry } of c.zombies) ref(file, index, 'loot', 'loot table', entry.loot, loot);
  for (const { file, index, entry } of c.loot)
    entry.entries.forEach((e, i) => ref(file, index, `entries[${i}].item`, 'item', e.item, items));
  for (const { file, index, entry } of c.spawns) {
    entry.members.forEach((m, i) => ref(file, index, `members[${i}].zombie`, 'zombie', m.zombie, zombies));
    entry.scatter.forEach((m, i) => ref(file, index, `scatter[${i}].zombie`, 'zombie', m.zombie, zombies));
  }
  const bases = new Map(c.bases.map((b) => [b.entry.id, b.entry]));
  for (const { file, index, entry } of c.nights) {
    const base = bases.get(entry.base);
    if (!base) ref(file, index, 'base', 'base', entry.base, bases);
    const points = new Set(base?.spawnPoints.map((p) => p.id) ?? []);
    entry.waves.forEach((w, wi) =>
      w.spawns.forEach((sp, si) => {
        ref(file, index, `waves[${wi}].spawns[${si}].zombie`, 'zombie', sp.zombie, zombies);
        if (base) ref(file, index, `waves[${wi}].spawns[${si}].point`, `spawn point of ${base.id}`, sp.point, points);
      }),
    );
  }
}
