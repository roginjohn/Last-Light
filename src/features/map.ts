import type { FeatureModule } from '../app/featureModule';
import { getExplore, registerExplore } from '../sim/explore';
import { playerOf } from '../sim/player';
import { getRadio } from '../sim/radio';
import { getGarage } from '../sim/garage/handle';
import { campaignOf } from '../sim/campaign/hook';
import { getOutposts } from '../sim/outposts/handle';
import { rosterOf } from '../sim/roster/hook';
import { gridOf } from '../sim/grid/hook';
import { tidesOf } from '../sim/tides/hook';
import { journalOf } from '../sim/journal/hook';
import { getScout } from '../sim/scout';
import { getClock } from '../sim/time';
import type { MapBase, MapPin } from '../ui/map/types';
import type * as MapViews from './views/mapView';

/** Seconds between minimap updates. */
const EVERY = 0.2;
/** Relay masts in the campaign (GAME_PLAN §15); one is on the lighthouse isle (B33). */
const MASTS = 5;

export const map: FeatureModule = {
  id: 'map',
  description:
    'The map (B32, mockups 05 and 41): fog of war revealed tile by tile and saved, the Map tab (pan, zoom, pins, waypoint, objectives) and the HUD minimap.',
  defaultEnabled: true,
  install({ sim, content, hud, onFrame, debugValue }) {
    const rook = playerOf(sim);
    if (!rook) return;
    const explore = registerExplore(sim, content, rook.eid, rook.home);
    hud.actions.map = {
      waypoint: (at) => sim.commands.push('map/waypoint', { at }),
      travel: (to) => sim.commands.push('outpost/travel', { to }),
    };
    // The map's shapes load in their own chunk after startup.
    let views: typeof MapViews | null = null;
    void import('./views/mapView').then((m) => (views = m));
    let base: MapBase | null = null,
      seen = new Uint8Array(0),
      version = -1,
      wait = 0,
      last = '';
    const T = sim.c.Transform;
    /** A copy of the seen tiles, remade only when one is revealed. */
    const seenNow = (b: MapBase) => {
      if (explore.version() === version) return seen;
      version = explore.version();
      seen = new Uint8Array(b.cols * b.rows);
      for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) seen[r * b.cols + c] = explore.seen(c, r) ? 1 : 0;
      return seen;
    };
    /** Whether the tile under (x, z) has been seen. */
    const seenAt = (x: number, z: number) =>
      !!base && explore.seen(Math.floor((x - base.origin.x) / base.size), Math.floor((z - base.origin.z) / base.size));
    /** Scout, a supply drop not yet opened, roaming hordes spotted (B45), stashes a clue pinned (B53), and donor vehicles seen but not yet stripped (B34). */
    const livePins = (): MapPin[] => {
      const out: MapPin[] = [];
      const s = getScout(sim)?.eid() ?? -1;
      if (s >= 0) out.push({ id: 'scout', name: 'Scout', kind: 'scout', x: T.x[s] ?? 0, z: T.z[s] ?? 0 });
      const drop = getRadio(sim)?.drop();
      if (drop && !drop.opened) out.push({ id: 'drop', name: drop.name, kind: 'drop', x: drop.x, z: drop.z });
      for (const h of rosterOf(sim)?.spottedHordes() ?? [])
        out.push({ id: `horde-${h.id}`, name: `Horde · ~${h.size}`, kind: 'horde', x: h.x, z: h.z }); // B45
      for (const p of journalOf(sim)?.pins() ?? []) out.push({ ...p, kind: 'stash' }); // B53: clues
      return [...out, ...placePins()];
    };
    /** Donors seen and not yet stripped (B34); outposts seen, and every claimed one (B38). */
    const placePins = (): MapPin[] => [
      ...(getGarage(sim)?.donors.list() ?? [])
        .filter((d) => !d.stripped && seenAt(d.def.x, d.def.z))
        .map((d): MapPin => ({ id: d.def.id, name: `${d.def.name} · ${d.def.place}`, kind: 'vehicle', x: d.def.x, z: d.def.z })),
      ...(getOutposts(sim)?.list() ?? [])
        .filter((o) => o.claimed || seenAt(o.def.x, o.def.z))
        .map((o): MapPin => ({ id: o.def.id, name: o.def.name, kind: 'outpost', x: o.def.x, z: o.def.z })),
      // Mobile outposts (B49: the trawler) wherever they lie.
      ...(getOutposts(sim)?.mobiles() ?? []).map((m): MapPin => ({ id: m.id, name: m.name, kind: 'outpost', x: m.x, z: m.z })),
    ];
    /** Fast travel to home and each claimed outpost (B38): the trip in game minutes, or why not now. */
    const travel = () => {
      const o = getOutposts(sim);
      if (!o) return undefined;
      const perSecond = (12 * 60) / content.balance.time.day; // game minutes per clock second, by day
      const out: Record<string, { minutes: number; why: string | null }> = {};
      for (const id of [
        'home',
        ...o
          .list()
          .filter((x) => x.claimed)
          .map((x) => x.def.id),
        ...o.mobiles().map((m) => m.id),
      ]) {
        const s = o.travelSeconds(id);
        out[id] = { minutes: Number.isFinite(s) ? Math.max(1, Math.round(s * perSecond)) : 0, why: o.travelWhy(id) };
      }
      return out;
    };
    const mastsFound = (b: MapBase) =>
      b.pins.filter(
        (p) => p.kind === 'mast' && explore.seen(Math.floor((p.x - b.origin.x) / b.size), Math.floor((p.z - b.origin.z) / b.size)),
      ).length;
    /** Night and the power grid (B46): the overlay darkens the map at dusk and night and lights lit zones. */
    const gridKey = () => `${getClock(sim)?.phase()},${gridOf(sim)?.version() ?? -1}`;
    const gridView = () => {
      const phase = getClock(sim)?.phase();
      const grid = gridOf(sim);
      return { night: phase === 'dusk' || phase === 'night', ...(grid ? { grid: grid.map() } : {}) };
    };
    /** Horde tides (B47): spotted ones on the map with where they're heading. */
    const tidesKey = () => tidesOf(sim)?.version() ?? -1;
    const tidesView = () => {
      const t = tidesOf(sim);
      return t ? { tides: t.map() } : {};
    };
    onFrame((dt, camera) => {
      if (!views) return;
      base ??= views.mapBase(content, rook.home);
      if ((wait -= dt) > 0) return;
      wait = EVERY;
      // The camera looks along its local −z: its yaw turns the minimap.
      const e = camera.matrixWorld.elements;
      const rx = T.x[rook.eid] ?? 0,
        rz = T.z[rook.eid] ?? 0,
        heading = T.rot[rook.eid] ?? 0,
        yaw = Math.atan2(-(e[8] ?? 0), -(e[10] ?? 1));
      const live = livePins();
      // Only a change re-renders the map and minimap: standing still costs nothing.
      const trips = travel();
      const key = `${JSON.stringify(trips)}${gridKey()},${tidesKey()},${Math.round(rx * 2)},${Math.round(rz * 2)},${Math.round(heading * 20)},${Math.round(yaw * 50)},${explore.version()},${live.map((p) => `${Math.round(p.x)}:${Math.round(p.z)}`).join(';')}`;
      if (key === last) return;
      last = key;
      hud.hasMap.value = true;
      hud.map.value = {
        base,
        seen: seenNow(base),
        count: explore.count(),
        rook: { x: rx, z: rz, heading },
        yaw,
        waypoint: explore.waypoint(),
        live,
        masts: { found: mastsFound(base), total: MASTS, ...(campaignOf(sim)?.progress() ?? {}) },
        ...(trips ? { travel: trips } : {}),
        ...gridView(),
        ...tidesView(),
      };
    });
    debugValue('map.explored', () => getExplore(sim)?.count() ?? 0);
    debugValue('map.waypoint', () => {
      const w = explore.waypoint();
      return w ? `${Math.round(w.x)},${Math.round(w.z)}` : '';
    });
  },
};
