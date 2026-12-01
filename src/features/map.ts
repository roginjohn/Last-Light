import type { FeatureModule } from '../app/featureModule';
import { getExplore, registerExplore } from '../sim/explore';
import { playerOf } from '../sim/player';
import { getRadio } from '../sim/radio';
import { getGarage } from '../sim/garage/handle';
import { getScout } from '../sim/scout';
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
    hud.actions.map = { waypoint: (at) => sim.commands.push('map/waypoint', { at }) };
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
    /** Scout, a supply drop not yet opened, and donor vehicles seen but not yet stripped (B34). */
    const livePins = (): MapPin[] => {
      const out: MapPin[] = [];
      const s = getScout(sim)?.eid() ?? -1;
      if (s >= 0) out.push({ id: 'scout', name: 'Scout', kind: 'scout', x: T.x[s] ?? 0, z: T.z[s] ?? 0 });
      const drop = getRadio(sim)?.drop();
      if (drop && !drop.opened) out.push({ id: 'drop', name: drop.name, kind: 'drop', x: drop.x, z: drop.z });
      for (const d of getGarage(sim)?.donors.list() ?? [])
        if (
          !d.stripped &&
          base &&
          explore.seen(Math.floor((d.def.x - base.origin.x) / base.size), Math.floor((d.def.z - base.origin.z) / base.size))
        )
          out.push({ id: d.def.id, name: `${d.def.name} · ${d.def.place}`, kind: 'vehicle', x: d.def.x, z: d.def.z });
      return out;
    };
    const mastsFound = (b: MapBase) =>
      b.pins.filter(
        (p) => p.kind === 'mast' && explore.seen(Math.floor((p.x - b.origin.x) / b.size), Math.floor((p.z - b.origin.z) / b.size)),
      ).length;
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
      const key = `${Math.round(rx * 2)},${Math.round(rz * 2)},${Math.round(heading * 20)},${Math.round(yaw * 50)},${explore.version()},${live.map((p) => `${Math.round(p.x)}:${Math.round(p.z)}`).join(';')}`;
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
        masts: { found: mastsFound(base), total: MASTS },
      };
    });
    debugValue('map.explored', () => getExplore(sim)?.count() ?? 0);
    debugValue('map.waypoint', () => {
      const w = explore.waypoint();
      return w ? `${Math.round(w.x)},${Math.round(w.z)}` : '';
    });
  },
};
