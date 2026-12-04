import type { Content } from '../content';
import type { Part, Vehicle } from '../content/schemas';
import type { BaseHandle } from '../sim/base';
import type { Garage, OwnedVehicle } from '../sim/garage';
import type { FullStats } from '../sim/garage/stats';
import type { PlayerHandle } from '../sim/player';
import { getScavenge } from '../sim/scavenge';
import type { Simulation } from '../sim/simulation';
import type { Driving } from '../sim/vehicles';
import { rangeOf } from '../sim/vehicles/handling';
import type { HudStore } from '../ui/store';
import { EN_DRIVE } from '../ui/strings/enDrive';
import { feedOf, ownPrompt, type Prompt } from './prompt';
import type { VehicleHudView } from '../ui/vehicle/types';

const G = EN_DRIVE.garage;
const D = EN_DRIVE.drive;

interface UiDeps {
  sim: Simulation;
  content: Content;
  hud: HudStore;
  rook: PlayerHandle;
}

/**
 * The garage's feed and the donor's prompt (B34). Loaded after startup: it's text and checks, and the
 * game plays the same without it for the first moments.
 */
export function garageUi({ sim, content, hud, rook }: UiDeps, g: Garage, base: BaseHandle): { update(): void } {
  const feed = feedOf(hud);
  const itemName = (id: string) => (content.items.has(id) ? content.items.get(id).name : id);
  const nameOf = (uid: number) => g.vehicles().find((x) => x.uid === uid)?.name ?? '';
  sim.events.on('garage/stripped', (e) => feed(G.feed.stripped(e.name)));
  sim.events.on('garage/started', (e) => {
    if (g.defOf(e.vehicle)?.obtained === 'craft') feed(G.feed.started(e.name));
  });
  sim.events.on('garage/fitted', (e) => feed(G.feed.fitted(itemName(e.item), nameOf(e.uid))));
  sim.events.on('garage/removed', (e) => feed(G.feed.removed(itemName(e.item), e.where)));
  sim.events.on('garage/ready', (e) => feed(G.feed.ready(e.name)));
  sim.events.on('garage/looked', (e) => feed(G.feed.looked(e.name)));
  const show = ownPrompt(hud);
  return {
    update() {
      const T = sim.c.Transform;
      const x = T.x[rook.eid] ?? 0,
        z = T.z[rook.eid] ?? 0;
      const d = g.donors.near(x, z);
      if (!d || base.repairable(x, z) >= 0) return show(null);
      const why = g.donors.why(x, z);
      show({ key: why ? '' : 'E', text: why ? G.why[why](d.name) : G.strip(d.name), detail: '', progress: g.donors.progress() });
    },
  };
}

/** On the water (B37, mockup 24): knots, the outboard and how loud, fuel with the minutes it lasts at top speed, the hull, the cargo. */
function boatView(
  veh: OwnedVehicle,
  def: Vehicle,
  stats: FullStats,
  kmh: number,
  partOf: (item: string) => Part | undefined,
  itemName: (item: string) => string,
): NonNullable<VehicleHudView['boat']> {
  const slotOf = (kind: string) => def.slots.find((s) => s.kind === kind);
  const fitted = (kind: string) => {
    const s = slotOf(kind);
    return s ? veh.parts[s.id] : undefined;
  };
  const engine = fitted('engine');
  const hull = fitted('hull');
  const used = (veh.cargo ?? []).filter(Boolean).length;
  return {
    sub: D.outboard(veh.name, engine ? itemName(engine.item) : ''),
    knots: Math.round(kmh / 1.852),
    noise: D.noiseLevel(stats.noise),
    fuel:
      stats.fuel > 0 ? { share: veh.fuel / Math.max(1, stats.tank), minutes: rangeOf(veh.fuel, stats.fuel, stats.speed).minutes } : null,
    hull: hull ? hull.durability / (partOf(hull.item)?.durability ?? hull.durability) : 0,
    cargo: stats.cargo > 0 ? { used, size: stats.cargo } : null,
  };
}

/** The HUD while driving: speed, fuel, the most worn part, lights and the trailer. */
function hudView(
  g: Garage,
  d: Driving,
  uid: number,
  partOf: (item: string) => Part | undefined,
  itemName: (item: string) => string,
): VehicleHudView | null {
  const veh = g.vehicles().find((x) => x.uid === uid),
    def = veh && g.defOf(veh.vehicle),
    stats = g.stats(uid),
    car = d.car(uid);
  if (!veh || !def || !stats || !car) return null;
  const worst = def.slots.reduce(
    (w, s) => {
      const f = veh.parts[s.id];
      const left = f ? f.durability / (partOf(f.item)?.durability ?? f.durability) : 1;
      return left < w.left ? { name: s.name, left } : w;
    },
    { name: '', left: 1 },
  );
  const trailer = veh.tow !== undefined ? g.vehicles().find((x) => x.uid === veh.tow) : undefined;
  const boat = def.handling?.draft ? boatView(veh, def, stats, Math.abs(d.speed(uid)) * 3.6, partOf, itemName) : undefined;
  const sail = d.aboard()?.sail;
  return {
    ...(boat ? { boat } : {}),
    ...(sail !== undefined ? { sail } : {}),
    name: veh.name,
    speed: Math.round(Math.abs(d.speed(uid)) * 3.6),
    fuel: stats.fuel > 0 ? { litres: Math.round(veh.fuel * 10) / 10, tank: stats.tank } : null,
    condition: Math.round(worst.left * 20) / 20,
    worst: worst.name,
    lights: stats.light > 0 ? car.lights : null,
    towing: trailer?.name ?? null,
  };
}

/** Driving's feed, E's prompt beside a vehicle (or Get out) and the vehicle HUD (B35). Loaded with the driving sim. */
export function drivingUi({ sim, content, hud, rook }: UiDeps, g: Garage, d: Driving): { update(): void } {
  const feed = feedOf(hud);
  const partOf = (item: string) => (content.items.has(item) ? content.items.get(item).part : undefined);
  const slotName = (uid: number, slot: string) => {
    const veh = g.vehicles().find((x) => x.uid === uid);
    return (veh && g.defOf(veh.vehicle)?.slots.find((s) => s.id === slot)?.name) ?? slot;
  };
  sim.events.on('vehicle/empty', (e) => feed(D.feed.empty(e.name)));
  sim.events.on('vehicle/broke', (e) => feed(D.feed.broke(e.name, slotName(e.uid, e.slot))));
  sim.events.on('vehicle/hitched', (e) => feed(D.feed.hitched(e.on)));
  const nameOf = (uid: number) => g.vehicles().find((x) => x.uid === uid)?.name ?? '';
  sim.events.on('vehicle/noLand', () => feed(D.feed.noLand));
  sim.events.on('vehicle/slept', (e) => feed(D.feed.slept(nameOf(e.uid))));
  sim.events.on('vehicle/netted', (e) => feed(D.feed.netted(e.count, e.left)));
  let sailUp: boolean | undefined;
  sim.events.on('vehicle/moored', (e) => feed(D.feed.moored(nameOf(e.uid), e.moored)));
  sim.events.on('vehicle/hauled', (e) => {
    const place = content.balance.vehicles.water.launches.find((l) => l.id === e.launch)?.name ?? '';
    feed(D.feed.hauled(nameOf(e.uid), place));
  });
  sim.events.on('vehicle/refuelled', (e) => {
    const veh = g.vehicles().find((x) => x.uid === e.uid);
    if (veh && e.litres >= (g.stats(e.uid)?.tank ?? Infinity) - 0.01) feed(D.feed.full(veh.name));
  });
  /** What E would do: get out (driving, nearly stopped), get in, refuel, hitch or unhitch; null otherwise. */
  /** In the seat: the search's own prompt beside a wreck (B37), else how to get out. */
  const seated = (uid: number): Prompt | null => {
    if ((getScavenge(sim)?.target() ?? -1) >= 0) return null;
    // B49: aboard a van or the trawler, holding E sleeps (dusk, night) or hauls the net (by day).
    const ab = d.aboard();
    if (ab?.action === 'sleep') return { key: 'E', text: D.sleep, detail: 'hold', progress: ab.progress };
    if (ab?.action === 'winch') return { key: 'E', text: D.haul(ab.hauls), detail: 'hold', progress: ab.progress };
    if (ab?.winch && ab.winch !== 'moving' && D.winchWhy[ab.winch] && !d.canExit())
      return { key: '', text: D.winchWhy[ab.winch] ?? '', detail: '' };
    if (!d.canExit()) return { key: '', text: D.row, detail: '' };
    return Math.abs(d.speed(uid)) < 1.5 ? { key: 'E', text: D.exit, detail: '' } : null;
  };
  const promptFor = (): Prompt | null => {
    const T = sim.c.Transform;
    const uid = d.driving();
    if (uid !== null) return seated(uid);
    const a = d.actionAt(T.x[rook.eid] ?? 0, T.z[rook.eid] ?? 0);
    if (!a) return null;
    if (a.action !== 'enter') return { key: 'E', text: a.action === 'hitch' ? D.hitch(a.name) : D.unhitch(a.name), detail: '' };
    if (a.missing.length) return { key: '', text: D.needs(a.name, a.missing.map((s) => slotName(a.uid, s)).join(', ')), detail: '' };
    return { key: 'E', text: D.enter(a.name), detail: a.refuel ? D.refuel : '', progress: d.pouring() };
  };
  const show = ownPrompt(hud);
  return {
    update() {
      show(promptFor());
      const uid = d.driving();
      const sail = d.aboard()?.sail;
      if (sail !== undefined && sailUp !== undefined && sail !== sailUp) feed(D.feed.sail(sail));
      sailUp = sail;
      hud.set(
        hud.vehicle,
        uid !== null ? hudView(g, d, uid, partOf, (id) => (content.items.has(id) ? content.items.get(id).name : id)) : null,
      );
    },
  };
}
