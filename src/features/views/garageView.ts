import type { Content } from '../../content';
import type { Part, Vehicle, VehicleStat } from '../../content/schemas';
import type { Garage, GarageRefusal, OwnedVehicle } from '../../sim/garage';
import type { Fitted, FullStats } from '../../sim/garage/stats';
import type { GarageChoice, GarageSlotView, GarageVehicleView, GarageView } from '../../ui/garage/types';
import { EN_GARAGE } from '../../ui/strings/enGarage';
import { browserStorage, ownedCosmetics } from '../../save/look';

const G = EN_GARAGE;
const reason = (r: GarageRefusal | null) => (r ? (G.reasons[r] ?? r) : null);
const seconds = (s: number) => `${Math.max(0, Math.ceil(s))} s`;

/** A part's own numbers, for its line in the picker ("+60 km/h · 2.5 L/km · heard 40 m"). */
function partDetail(p: Part): string {
  return (Object.entries(p.stats) as [VehicleStat, number | undefined][])
    .filter(([, n]) => n !== undefined && n > 0)
    .map(([k, n]) => G.partStats[k](n ?? 0))
    .join(' · ');
}

/** The mockup's stats block. */
function statsOf(def: Vehicle, s: FullStats, fuel: number): GarageVehicleView['stats'] {
  const out: GarageVehicleView['stats'] = [{ label: G.stats.speed, value: G.kmh(s.speed) }];
  if (def.model !== 'bicycle') out.push({ label: G.stats.fuel, value: G.lkm(s.fuel) }, { label: G.stats.tank, value: G.litres(s.tank) });
  out.push({ label: G.stats.cargo, value: G.slots(s.cargo) }, { label: G.stats.noise, value: G.noise(s.noise), warn: s.noise >= 40 });
  out.push({ label: G.stats.seats, value: G.seats(s.seats) });
  if (s.fuel > 0) out.push({ label: G.stats.inTank, value: G.litres(fuel) });
  if (def.slots.some((x) => x.kind === 'ram')) out.push({ label: G.stats.ram, value: G.ram[s.ram] ?? G.ram[0] });
  if (def.slots.some((x) => x.kind === 'armor')) out.push({ label: G.stats.armor, value: G.armor(s.armor) });
  if (def.slots.some((x) => x.kind === 'lights')) out.push({ label: G.stats.light, value: G.light(s.light) });
  // B49: a sail, a net winch, a salvage hook, a bunk.
  if (def.slots.some((x) => x.kind === 'sail')) out.push({ label: G.stats.sail, value: s.sail > 0 ? G.kmh(s.sail) : G.lkm(0) });
  if (def.slots.some((x) => x.kind === 'winch')) out.push({ label: G.stats.winch, value: G.nets(s.haul) });
  if (s.salvage > 0) out.push({ label: G.stats.salvage, value: G.salvage(s.salvage) });
  if (def.handling?.bed) out.push({ label: G.stats.bed, value: G.bunk });
  return out;
}

/** The parts on hand that fit an empty slot, one line per kind of part. */
function choicesFor(content: Content, garage: Garage, veh: OwnedVehicle, def: Vehicle, slot: Vehicle['slots'][number]): GarageChoice[] {
  return content.items.all.flatMap((i) => {
    const p = i.part;
    if (p?.kind !== slot.kind || !p.fits.includes(def.id)) return [];
    const have = garage.have(i.id);
    if (have.count === 0) return [];
    return [
      {
        item: i.id,
        name: i.name,
        quality: p.quality,
        wear: Math.min(1, have.best / p.durability),
        count: have.count,
        detail: partDetail(p),
        reason: reason(garage.checkInstall(veh.uid, slot.id, i.id)),
      },
    ];
  });
}

/** An empty slot's line: what it needs to be fitted, or whether it's needed to drive. */
function emptyDetail(content: Content, slot: Vehicle['slots'][number], locked: boolean): string {
  if (locked) {
    const name = slot.tech && content.tech.has(slot.tech) ? content.tech.get(slot.tech).name : '';
    return G.needs[slot.tech ?? ''] ?? G.needsTech(name);
  }
  return slot.required ? G.required : G.optional;
}

/** A fitted part's name, quality and wear left (0..1); null for an empty slot. */
function fittedOf(content: Content, f: Fitted | undefined): { name: string; part: Part; wear: number } | null {
  const item = f && content.items.has(f.item) ? content.items.get(f.item) : null;
  if (!f || !item?.part) return null;
  return { name: item.name, part: item.part, wear: Math.max(0, Math.min(1, f.durability / item.part.durability)) };
}

/** A fitted part: why it can't come off, and (worn) why it can't be repaired; an empty slot has neither. */
function fittedActions(
  garage: Garage,
  uid: number,
  slot: string,
  wear: number | null,
): Pick<GarageSlotView, 'removeReason' | 'repairReason'> {
  if (wear === null) return { removeReason: null };
  const removeReason = reason(garage.checkRemove(uid, slot));
  return wear < 1 ? { removeReason, repairReason: reason(garage.checkRepair(uid, slot)) } : { removeReason };
}

/** How far the lift's job on this slot has got (0..1), or null. */
function workingOn(garage: Garage, uid: number, slot: string): number | null {
  const job = garage.job();
  return job?.uid === uid && job.slot === slot ? job.progress / job.time : null;
}

function slotView(content: Content, garage: Garage, veh: OwnedVehicle, def: Vehicle, slot: Vehicle['slots'][number]): GarageSlotView {
  const f = veh.parts[slot.id];
  const fit = fittedOf(content, f);
  const locked = !!slot.tech && !garage.knows(slot.tech);
  return {
    id: slot.id,
    name: slot.name,
    part: fit?.name ?? null,
    detail: fit ? G.detail(G.quality[fit.part.quality] ?? '', fit.wear) : emptyDetail(content, slot, locked),
    quality: fit?.part.quality ?? 0,
    wear: fit?.wear ?? 0,
    required: slot.required,
    locked,
    working: workingOn(garage, veh.uid, slot.id),
    choices: f ? [] : choicesFor(content, garage, veh, def, slot),
    ...fittedActions(garage, veh.uid, slot.id, fit?.wear ?? null),
  };
}

/** Where a boat can be hauled (B36): every launch spot, and whether it's there now. */
function haulsOf(content: Content, veh: OwnedVehicle, sea: boolean): NonNullable<GarageVehicleView['hauls']> {
  return content.balance.vehicles.water.launches
    .filter((l) => sea || !l.sea)
    .map((l) => {
      const here = !!veh.at && Math.hypot(veh.at.x - l.x, veh.at.z - l.z) < 6;
      return { launch: l.id, label: here ? G.hauledHere(l.name) : G.haul(l.name), here };
    });
}

/** Paint, decal and name (B49): the choices and whether a coat can go on now. */
function looksOf(content: Content, garage: Garage, veh: OwnedVehicle): NonNullable<GarageVehicleView['looks']> | null {
  const L = content.balance.vehicles.looks;
  if (!L) return null;
  const paint = veh.look?.paint ?? 'factory',
    decal = veh.look?.decal ?? 'none';
  // Why not with a change that differs from now (the same look is 'whole', which the panel knows).
  const other = L.paints.find((p) => p.id !== paint)?.id ?? 'factory';
  const why = garage.checkLook(veh.uid, other, decal);
  const name = (id: string) => (content.items.has(id) ? content.items.get(id).name : id).toLowerCase();
  const owned = ownedCosmetics(browserStorage());
  return {
    // A cosmetic paint (B53) shows once a challenge has given it to the account.
    paints: [
      { id: 'factory', name: G.factory, color: '' },
      ...L.paints
        .filter((p) => !p.cosmetic || p.id === paint || owned.has(p.cosmetic))
        .map((p) => ({ id: p.id, name: p.name, color: p.color })),
    ],
    decals: L.decals.map((d) => ({ id: d.id, name: d.name })),
    paint,
    decal,
    cost: L.cost.map((c) => `${c.count} ${name(c.item)}`).join(', '),
    why: why && why !== 'whole' ? reason(why) : null,
  };
}

function vehicleView(content: Content, garage: Garage, veh: OwnedVehicle): GarageVehicleView | null {
  const def = garage.defOf(veh.vehicle);
  const stats = garage.stats(veh.uid);
  if (!def || !stats) return null;
  const missing = garage.missing(veh.uid);
  const filled = def.slots.filter((s) => veh.parts[s.id]).length;
  return {
    uid: veh.uid,
    name: veh.name,
    kind: def.name,
    sub: def.obtained === 'craft' ? G.sub.craft(stats.cargo) : G.sub.restore(stats.cargo),
    title: G.title(def.name, veh.name, filled, def.slots.length),
    slots: def.slots.map((s) => slotView(content, garage, veh, def, s)),
    stats: statsOf(def, stats, veh.fuel),
    ready: missing.length === 0,
    ...(def.handling?.draft ? { hauls: haulsOf(content, veh, !!def.handling.sea) } : {}),
    ...(def.handling ? { looks: looksOf(content, garage, veh) } : {}),
    status:
      missing.length === 0
        ? def.handling?.draft
          ? G.readyBoat
          : G.ready
        : G.missing(missing.map((id) => def.slots.find((s) => s.id === id)?.name ?? id).join(', ')),
  };
}

/** The Garage tab (B34, mockup 25), built from the sim. A chunk of its own, loaded just after startup. */
export function garageView(content: Content, garage: Garage): GarageView {
  const job = garage.job();
  const owner = job ? garage.vehicles().find((x) => x.uid === job.uid) : undefined;
  const slotName = owner ? (garage.defOf(owner.vehicle)?.slots.find((s) => s.id === job?.slot)?.name ?? '') : '';
  const frames = content.balance.vehicles.vehicles.filter((x) => x.frame && garage.have(x.frame).count > 0);
  const vehicles = garage
    .vehicles()
    .map((x) => vehicleView(content, garage, x))
    .filter((x): x is GarageVehicleView => !!x);
  return {
    heading: G.heading,
    empty: vehicles.length > 0 ? null : garage.hasGarage() ? G.none : G.noGarage,
    vehicles,
    starts: frames.map((x) => ({ frame: x.frame ?? '', label: G.start(x.name), reason: reason(garage.checkStart(x.frame ?? '')) })),
    job: job
      ? {
          uid: job.uid,
          slot: job.slot,
          label: G.working(job.kind === 'install' ? G.fitting : G.removing, slotName, seconds(job.time - job.progress)),
          progress: job.progress / job.time,
          left: seconds(job.time - job.progress),
        }
      : null,
    note: G.note,
    away: !garage.atHome(),
    times: [content.balance.vehicles.install, content.balance.vehicles.remove, content.balance.vehicles.repair.time],
    repairCost: content.balance.vehicles.repair.cost
      .map((k) => `${k.count} ${(content.items.has(k.item) ? content.items.get(k.item).name : k.item).toLowerCase()}`)
      .join(', '),
  };
}
