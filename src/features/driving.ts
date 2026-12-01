import type { FeatureModule } from '../app/featureModule';
import { getBase } from '../sim/base';
import type { Garage } from '../sim/garage';
import { getGarage } from '../sim/garage/handle';
import { getInventory } from '../sim/inventory';
import { playerOf } from '../sim/player';
import type { Driving } from '../sim/vehicles';

/**
 * Driving (B35, GAME_PLAN §13, ADR 0040): get into a ready vehicle with E and drive it: the stick
 * points the way, Space brakes, Click or H sounds the horn, L the headlights, E gets out once it's
 * stopped; holding E beside it pours fuel from the backpack. The driving sim, the vehicles' models
 * and its HUD load in their own chunks after startup (their state lives in the garage's save part).
 */
export const driving: FeatureModule = {
  id: 'driving',
  description:
    'Driving (B35): get into a ready vehicle and drive it (point where to go), fuel and refuelling, engine noise and the horn, ramming (limited by mass), headlights, a trailer behind the pickup, wear, night damage to vehicles parked out; the vehicle HUD.',
  defaultEnabled: true,
  install({ sim, content, scene, bridge, hud, onFrame, groundHeight, debugValue }) {
    const base = getBase(sim),
      inv = getInventory(sim),
      rook = playerOf(sim);
    if (!base || !inv || !rook) return;
    let d: Driving | null = null;
    let fx: { update(): void } | null = null,
      ui: { update(): void } | null = null;
    // It loads once the garage (itself loaded after startup, B37) is there.
    let g: Garage | undefined;
    const load = (garage: Garage) =>
      void Promise.all([import('../sim/vehicles'), import('../render/features/vehicles'), import('./vehicleUi')]).then(([sv, rv, vu]) => {
        d = sv.registerDriving(sim, content, garage, inv, base, rook);
        fx = rv.createVehicleRender(scene, bridge, garage, d, groundHeight);
        ui = vu.drivingUi({ sim, content, hud, rook }, garage, d);
      });
    onFrame(() => {
      if (!g && (g = getGarage(sim))) load(g);
      fx?.update();
      ui?.update();
    });
    debugValue('vehicle.driving', () => {
      const uid = d?.driving() ?? null;
      return uid === null
        ? 'none'
        : `${g?.vehicles().find((x) => x.uid === uid)?.name ?? uid} ${Math.round(Math.abs(d?.speed(uid) ?? 0) * 3.6)} km/h`;
    });
  },
  onInput(input, sim) {
    if (input.drive) sim.commands.push('vehicle/drive', { mx: input.move.x, mz: input.move.z, ...input.drive });
  },
};
