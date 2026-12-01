import type { Inventory } from '../inventory';
import { Container } from '../inventory/containers';
import { rideOf, type DriveWorld } from './world';

/**
 * Cargo (B36): every vehicle with cargo space (a bed, a rack, a trailer, a boat's crates) carries its
 * own container. In it or beside it, its cargo takes the stash's place in the inventory, so the usual
 * moves load and unload it. Its slots are the owned record's `cargo`, so they're saved with it.
 */
function cargoBox(w: DriveWorld, boxes: Map<number, Container>, uid: number): Container | null {
  const veh = w.garage.vehicles().find((x) => x.uid === uid);
  const size = w.statsOf(uid)?.cargo ?? 0;
  if (!veh) return null;
  const had = boxes.get(uid);
  const kept = (veh.cargo ?? []).filter(Boolean).length;
  if (size <= 0 && kept === 0) return null;
  // Never fewer slots than it holds: taking the crates off doesn't lose what's in them.
  const want = Math.max(size, lastFilled(veh.cargo) + 1);
  if (had && had.slots === veh.cargo && had.size === want) return had;
  const c = new Container(`cargo-${uid}`, want);
  (veh.cargo ?? []).forEach((s, i) => (c.slots[i] = s ? { ...s } : null));
  veh.cargo = c.slots;
  boxes.set(uid, c);
  return c;
}

function lastFilled(list: readonly unknown[] | undefined): number {
  let i = (list?.length ?? 0) - 1;
  while (i >= 0 && !list?.[i]) i--;
  return i;
}

/** The cargo beside Rook (the one he's in first, else the nearest within reach of its side) becomes the inventory's side pane. */
export function cargoSide(w: DriveWorld, boxes: Map<number, Container>, inventory: Inventory, x: number, z: number): void {
  let best: number | null = w.driving,
    d = Infinity;
  if (best === null || !cargoBox(w, boxes, best)) {
    best = null;
    for (const c of w.cars.values()) {
      // Within reach of its side, as for getting in: at home, the stash shows unless he's right beside one.
      const e = Math.hypot(x - c.x, z - c.z) - (rideOf(w, c.uid)?.h.length ?? 0) / 2;
      if (e < d && e <= w.rules.reach && cargoBox(w, boxes, c.uid)) [best, d] = [c.uid, e];
    }
  }
  const box = best !== null ? cargoBox(w, boxes, best) : null;
  const name = best !== null ? (w.garage.vehicles().find((v) => v.uid === best)?.name ?? '') : '';
  if (box !== inventory.side()?.c) inventory.setSide(box ? { c: box, name } : null);
  for (const uid of boxes.keys()) if (!w.cars.has(uid)) boxes.delete(uid);
}
