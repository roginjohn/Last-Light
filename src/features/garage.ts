import type { FeatureModule } from '../app/featureModule';
import { getBase } from '../sim/base';
import type { Garage } from '../sim/garage';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type * as GarageRender from '../render/features/garage';
import type * as GarageViews from './views/garageView';

/**
 * The Garage and part slots (B34, GAME_PLAN §13, mockup 25): a Garage station at home builds vehicles
 * from parts in slots. The bicycle starts from a crafted frame; the pickup is restored from Rusty,
 * a donor at Hale Farm (hold E beside it with a wrench). The inventory's Garage tab fits and takes off
 * parts and shows each vehicle's stats; the lift draws the vehicles at home with the parts they have.
 */
export const garage: FeatureModule = {
  id: 'garage',
  description:
    'The Garage (B34): a station that builds vehicles from parts in slots (quality, durability, stats, required slots); a bicycle from a crafted frame, a pickup restored from a donor in the world; the Garage tab.',
  defaultEnabled: true,
  install({ sim, content, scene, hud, onFrame, groundHeight, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook) return;
    // The garage sim (B37: after startup; its save slice waits for it), the tab's view, the vehicles' models and the text load in chunks of their own.
    let g: Garage | null = null;
    let views: typeof GarageViews | null = null;
    let fx: ReturnType<typeof GarageRender.createGarageFx> | null = null;
    let ui: { update(): void } | null = null;
    void import('../sim/garage').then((m) => {
      const garage = (g = m.registerGarage(sim, content, inv, base, rook));
      void import('./views/garageView').then((v) => (views = v));
      void import('../render/features/garage').then((r) => (fx = r.createGarageFx(scene, garage, groundHeight)));
      void import('./vehicleUi').then((u) => (ui = u.garageUi({ sim, content, hud, rook }, garage, base)));
    });

    hud.actions.garage = {
      install: (vehicle, slot, item) => sim.commands.push('garage/install', { vehicle, slot, item }),
      remove: (vehicle, slot) => sim.commands.push('garage/remove', { vehicle, slot }),
      cancel: () => sim.commands.push('garage/cancel', {}),
      start: (frame) => sim.commands.push('garage/start', { frame }),
      repair: (vehicle, slot) => sim.commands.push('garage/repair', { vehicle, slot }),
      haul: (uid, launch) => sim.commands.push('vehicle/haul', { uid, launch }),
      look: (vehicle, paint, decal) => sim.commands.push('garage/look', { vehicle, paint, decal }),
      name: (vehicle, name) => sim.commands.push('garage/name', { vehicle, name }),
    };

    /** The tab shows once vehicles are known about: the tech, a garage or a vehicle. */
    const shown = (g: Garage) => g.knows('vehicles') || g.hasGarage() || g.vehicles().length > 0;
    let key = '';
    onFrame((dt) => {
      fx?.update(dt);
      ui?.update();
      if (hud.menu.peek() !== 'inventory' || !views || !g) return;
      if (!shown(g)) return void (hud.garage.peek() && (hud.garage.value = null));
      const next = `${g.version()}|${inv.version()}|${Math.floor((g.job()?.progress ?? 0) * 4)}`;
      if (next === key && hud.garage.peek()) return;
      key = next;
      hud.garage.value = views.garageView(content, g);
    });
    debugValue('garage.vehicles', () =>
      (g?.vehicles() ?? [])
        .map((x) => `${x.name}:${Object.keys(x.parts).length}${g?.missing(x.uid).length === 0 ? ':ready' : ''}`)
        .join(','),
    );
    debugValue('garage.job', () => {
      const j = g?.job();
      return j ? `${j.kind} ${j.slot} ${Math.round((j.progress / j.time) * 100)}%` : 'none';
    });
  },
};
