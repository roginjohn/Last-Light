import { isBoat, launchSpot, type DriveWorld } from './world';

/** Debug (`?debug=1`, tests): a vehicle with the best part for every slot and a full tank, beside (x, z); a boat at a launch spot. */
export function debugReady(w: DriveWorld, id: string, x: number, z: number): void {
  const { garage, content } = w;
  const def = garage.defOf(id);
  if (!def) return;
  const parts = Object.fromEntries(
    def.slots.flatMap((s) => {
      const best = content.items.all
        .filter((i) => i.part?.kind === s.kind && i.part.fits.includes(id))
        .sort((a, b) => (b.part?.quality ?? 0) - (a.part?.quality ?? 0))[0];
      return best?.part ? [[s.id, { item: best.id, durability: best.part.durability }]] : [];
    }),
  );
  const veh = garage.adopt(id, def.name, parts);
  if (!veh) return;
  veh.fuel = garage.stats(veh.uid)?.tank ?? 0;
  veh.at = (isBoat(def.handling) ? launchSpot(w, 0, def.launch) : null) ?? { x: x + 2.5, z, rot: 0 };
}
