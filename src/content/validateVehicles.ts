import type { Balance, Item, Structure, Tech } from './schemas';

interface Issue {
  file: string;
  where: string;
  message: string;
}
interface Entry<T> {
  file: string;
  index: number;
  entry: T;
}

/**
 * Vehicles (B34): the Garage is a station; frames, donor parts and parts' `fits` name real items and
 * vehicles; a slot's tech is a real node; a donor's parts go in slots of their kind that they fit.
 */
export function checkVehicles(
  b: Balance['vehicles'] | undefined,
  c: { items: Entry<Item>[]; structures: Entry<Structure>[]; tech: Entry<Tech>[] },
  issues: Issue[],
): void {
  if (!b) return;
  const file = 'balance/vehicles.json';
  const items = new Map(c.items.map((i) => [i.entry.id, i.entry]));
  const tech = new Set(c.tech.map((t) => t.entry.id));
  const vehicles = new Map(b.vehicles.map((x) => [x.id, x]));
  const garage = c.structures.find((s) => s.entry.id === b.garage)?.entry;
  if (garage?.kind !== 'station') issues.push({ file, where: '.garage', message: `"${b.garage}" isn't a station structure` });

  const itemRef = (where: string, id: string) => {
    if (!items.has(id)) issues.push({ file, where, message: `unknown item "${id}"` });
  };
  itemRef('.drive.fuel', b.drive.fuel);
  b.repair.cost.forEach((k, i) => itemRef(`.repair.cost[${i}].item`, k.item));
  const stations = new Set(c.structures.filter((s) => s.entry.kind === 'station').map((s) => s.entry.id));
  b.vehicles.forEach((veh, i) => {
    const at = `.vehicles[${i}]`;
    if (veh.station && !stations.has(veh.station))
      issues.push({ file, where: `${at}.station`, message: `"${veh.station}" isn't a station structure` });
    checkBoat(b, veh, at, (where, message) => issues.push({ file, where, message }));
    if (!veh.handling) issues.push({ file, where: `${at}.handling`, message: 'every vehicle needs its handling (B35)' });
    if (veh.obtained === 'craft' && !veh.frame)
      issues.push({ file, where: `${at}.frame`, message: 'a crafted vehicle needs a frame item' });
    if (veh.frame && !items.has(veh.frame)) issues.push({ file, where: `${at}.frame`, message: `unknown item "${veh.frame}"` });
    const ids = new Set<string>();
    veh.slots.forEach((s, j) => {
      if (ids.has(s.id)) issues.push({ file, where: `${at}.slots[${j}].id`, message: `duplicate slot "${s.id}"` });
      ids.add(s.id);
      if (s.tech && !tech.has(s.tech)) issues.push({ file, where: `${at}.slots[${j}].tech`, message: `unknown tech "${s.tech}"` });
    });
    if (!veh.slots.some((s) => s.required))
      issues.push({ file, where: `${at}.slots`, message: 'a vehicle needs at least one required slot' });
  });

  for (const { file: f, index, entry } of c.items) {
    const part = entry.part;
    if (!part) continue;
    for (const fit of part.fits)
      if (!vehicles.has(fit)) issues.push({ file: f, where: `[${index}].part.fits`, message: `unknown vehicle "${fit}"` });
    if (!part.fits.some((fit) => vehicles.get(fit)?.slots.some((s) => s.kind === part.kind)))
      issues.push({ file: f, where: `[${index}].part.kind`, message: `no vehicle it fits has a "${part.kind}" slot` });
  }

  b.donors.forEach((d, i) => {
    const at = `.donors[${i}]`;
    const veh = vehicles.get(d.vehicle);
    if (!veh) return issues.push({ file, where: `${at}.vehicle`, message: `unknown vehicle "${d.vehicle}"` });
    if (veh.obtained !== 'restore') issues.push({ file, where: `${at}.vehicle`, message: `"${d.vehicle}" is crafted, not restored` });
    d.parts.forEach((p, j) => {
      const slot = veh.slots.find((s) => s.id === p.slot);
      const part = items.get(p.item)?.part;
      if (!slot) issues.push({ file, where: `${at}.parts[${j}].slot`, message: `no slot "${p.slot}" on a ${veh.id}` });
      else if (!part || part.kind !== slot.kind || !part.fits.includes(veh.id))
        issues.push({ file, where: `${at}.parts[${j}].item`, message: `"${p.item}" doesn't fit the ${veh.id}'s ${slot.id} slot` });
    });
  });
}

/** Boats (B36–B37): a launch spot to start from (a known one if named); only boats go on the sea. */
function checkBoat(
  b: Balance['vehicles'],
  veh: Balance['vehicles']['vehicles'][number],
  at: string,
  issue: (where: string, message: string) => void,
): void {
  if (veh.handling?.draft && !b.water.launches.length) issue(at, 'boats need a launch spot (water.launches)');
  if (veh.launch && !b.water.launches.some((l) => l.id === veh.launch)) issue(`${at}.launch`, `unknown launch spot "${veh.launch}"`);
  if (veh.handling?.sea && !veh.handling.draft) issue(`${at}.handling.sea`, 'only boats go on the sea');
}

/** Outposts (B38): what claiming costs is real items; spot ids are unique. */
export function checkOutposts(o: Balance['outposts'] | undefined, items: ReadonlySet<string>, issues: Issue[]): void {
  if (!o) return;
  const file = 'balance/outposts.json';
  o.claim.cost.forEach((c, i) => {
    if (!items.has(c.item)) issues.push({ file, where: `.claim.cost[${i}].item`, message: `unknown item "${c.item}"` });
  });
  const ids = new Set<string>();
  o.spots.forEach((sp, i) => {
    if (ids.has(sp.id)) issues.push({ file, where: `.spots[${i}].id`, message: `duplicate outpost "${sp.id}"` });
    ids.add(sp.id);
  });
}

/** Survivors (B40): the bunk is a structure, the finds a loot table, the catch an item; names unique. */
export function checkSurvivors(
  s: Balance['survivors'] | undefined,
  known: { items: ReadonlySet<string>; structures: ReadonlySet<string>; loot: ReadonlySet<string> },
  issues: Issue[],
): void {
  if (!s) return;
  const file = 'balance/survivors.json';
  if (!known.structures.has(s.bed)) issues.push({ file, where: '.bed', message: `unknown structure "${s.bed}"` });
  if (!known.loot.has(s.roles.scavenger.loot))
    issues.push({ file, where: '.roles.scavenger.loot', message: `unknown loot table "${s.roles.scavenger.loot}"` });
  if (!known.items.has(s.roles.fisher.item))
    issues.push({ file, where: '.roles.fisher.item', message: `unknown item "${s.roles.fisher.item}"` });
  if (new Set(s.names).size !== s.names.length) issues.push({ file, where: '.names', message: 'names repeat' });
  if (s.names.length < s.cap + 1) issues.push({ file, where: '.names', message: 'fewer names than survivors (plus one waiting)' });
}

/**
 * What the trader may never sell (B41, GAME_PLAN §16): walls (anything a wall or gate is built from)
 * and relay parts (anything a relay mast's repair takes).
 */
export function neverSold(
  structures: readonly { kind: string; cost: readonly { item: string }[] }[],
  mastCost: readonly { item: string }[],
): Set<string> {
  const out = new Set(mastCost.map((c) => c.item));
  for (const s of structures) if (s.kind === 'wall' || s.kind === 'gate') for (const c of s.cost) out.add(c.item);
  return out;
}

/** The trader (B41): offers trade real items, ids are unique, and nothing he sells is a wall or relay part. */
export function checkTrader(
  t: Balance['trader'] | undefined,
  items: ReadonlySet<string>,
  never: ReadonlySet<string>,
  issues: Issue[],
): void {
  if (!t) return;
  const file = 'balance/trader.json';
  const ids = new Set<string>();
  t.offers.forEach((o, i) => {
    if (ids.has(o.id)) issues.push({ file, where: `.offers[${i}].id`, message: `duplicate offer "${o.id}"` });
    ids.add(o.id);
    for (const side of ['give', 'get'] as const)
      if (!items.has(o[side].item)) issues.push({ file, where: `.offers[${i}].${side}.item`, message: `unknown item "${o[side].item}"` });
    if (never.has(o.get.item))
      issues.push({ file, where: `.offers[${i}].get.item`, message: `the trader never sells walls or relay parts ("${o.get.item}")` });
  });
  if (t.every[0] > t.every[1]) issues.push({ file, where: '.every', message: 'the shortest gap is longer than the longest' });
  if (t.stock > t.offers.length) issues.push({ file, where: '.stock', message: 'more offers a visit than there are offers' });
}
