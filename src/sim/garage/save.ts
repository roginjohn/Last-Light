import * as v from 'valibot';
import { S } from '../persist';
import type { GarageJob, OwnedVehicle } from './types';

const FittedS = v.object({ item: v.string(), durability: S.num });

/**
 * The garage's save part (B34): the vehicles with their parts, the lift's job and the next id; where
 * each is parked, its fuel and its trailer (B35); its paint, decal and today's net hauls (B49).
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
      cargo: v.optional(v.array(v.nullable(v.object({ item: v.string(), count: S.int, durability: S.num })))),
      moored: v.optional(v.boolean()),
      look: v.optional(v.object({ paint: v.string(), decal: v.string() })),
      hauls: v.optional(v.object({ day: S.int, n: S.int })),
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
      ...(x.cargo ? { cargo: x.cargo.map((s) => (s ? { ...s } : null)) } : {}),
      ...(x.look ? { look: { ...x.look } } : {}),
      ...(x.hauls ? { hauls: { ...x.hauls } } : {}),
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
    .map(({ at, tow, cargo, moored, look, hauls, ...x }) => ({
      ...x,
      parts: Object.fromEntries(Object.entries(x.parts).filter(([, f]) => known.part(f.item))),
      ...(at ? { at: { ...at } } : {}),
      ...(tow !== undefined ? { tow } : {}),
      ...(cargo ? { cargo: cargo.map((s) => (s && known.item(s.item) ? { ...s } : null)) } : {}),
      ...(moored !== undefined ? { moored } : {}),
      ...(look ? { look: { ...look } } : {}),
      ...(hauls ? { hauls: { ...hauls } } : {}),
    }));
  const job = d.job && vehicles.some((x) => x.uid === d.job?.uid) && known.item(d.job.item) ? { ...d.job } : null;
  return { next: d.next, vehicles, job };
}
