import * as v from 'valibot';
import { S } from '../persist';
import type { GarageJob, OwnedVehicle } from './types';

const FittedS = v.object({ item: v.string(), durability: S.num });

/**
 * The garage's save part (B34): the vehicles with their parts, the lift's job and the next id; where
 * each is parked, its fuel and its trailer (B35).
 */
export const GarageSave = v.object({
  next: S.int,
  vehicles: v.array(
    v.object({
      uid: S.int,
      vehicle: v.string(),
      name: v.string(),
      parts: v.record(v.string(), FittedS),
      at: v.optional(v.object({ x: S.num, z: S.num, rot: S.num })),
      fuel: v.optional(S.num, 0),
      tow: v.optional(S.int),
    }),
  ),
  job: v.nullable(
    v.object({
      uid: S.int,
      slot: v.string(),
      kind: v.picklist(['install', 'remove', 'repair']),
      item: v.string(),
      durability: S.num,
      progress: S.num,
      time: S.num,
      blocked: v.boolean(),
    }),
  ),
});
type Saved = v.InferOutput<typeof GarageSave>;

export function saveGarage(next: number, vehicles: readonly OwnedVehicle[], job: GarageJob | null): Saved {
  return {
    next,
    vehicles: vehicles.map((x) => ({
      ...x,
      parts: Object.fromEntries(Object.entries(x.parts).map(([k, f]) => [k, { ...f }])),
      ...(x.at ? { at: { ...x.at } } : {}),
    })),
    job: job ? { ...job } : null,
  };
}

/** Back from a save: vehicles and parts no longer in the content are dropped, and so is a job for a vehicle that's gone. */
export function loadGarage(
  d: Saved,
  known: { vehicle(id: string): boolean; part(item: string): boolean; item(id: string): boolean },
): { next: number; vehicles: OwnedVehicle[]; job: GarageJob | null } {
  const vehicles = d.vehicles
    .filter((x) => known.vehicle(x.vehicle))
    .map(({ at, tow, ...x }) => ({
      ...x,
      parts: Object.fromEntries(Object.entries(x.parts).filter(([, f]) => known.part(f.item))),
      ...(at ? { at: { ...at } } : {}),
      ...(tow !== undefined ? { tow } : {}),
    }));
  const job = d.job && vehicles.some((x) => x.uid === d.job?.uid) && known.item(d.job.item) ? { ...d.job } : null;
  return { next: d.next, vehicles, job };
}
