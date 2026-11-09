import * as v from 'valibot';
import type { Simulation } from './simulation';

/**
 * Persistence hooks (B21, ADR 0024). Each sim module that holds game state registers a part: a key,
 * a valibot schema for its slice, and save/load. `save/` gathers the parts into a save file and hands
 * slices back on load (after validating and migrating them). A module never sees another's slice.
 */
export interface Part<T> {
  key: string;
  schema: v.GenericSchema<unknown, T>;
  save(): T;
  /** Restores the slice. Called after every module is registered, before the first tick. */
  load(data: T): void;
}

const parts = new WeakMap<Simulation, Map<string, Part<unknown>>>();

/** Registers a module's part of the save. One per key. */
export function persist<T>(sim: Simulation, part: Part<T>): void {
  let map = parts.get(sim);
  if (!map) parts.set(sim, (map = new Map()));
  if (map.has(part.key)) throw new Error(`Save part "${part.key}" registered twice`);
  map.set(part.key, part as Part<unknown>);
}

/** Every registered part's slice, by key. */
export function saveParts(sim: Simulation): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, p] of parts.get(sim) ?? []) out[key] = p.save();
  return out;
}

/**
 * Checks every slice against its part's schema. Returns the problems (key: message); an empty list
 * means `loadParts` can run. Slices for parts that aren't registered (a feature turned off) are ignored.
 */
export function checkParts(sim: Simulation, data: Readonly<Record<string, unknown>>): string[] {
  const issues: string[] = [];
  for (const [key, p] of parts.get(sim) ?? []) {
    if (!(key in data)) continue; // a part added since the save: it keeps its fresh state
    const r = v.safeParse(p.schema, data[key]);
    if (!r.success) issues.push(...r.issues.map((i) => `${key}${v.getDotPath(i) ? `.${v.getDotPath(i)}` : ''}: ${i.message}`));
  }
  return issues;
}

/** Hands each registered part its slice (validated with `checkParts` first). */
export function loadParts(sim: Simulation, data: Readonly<Record<string, unknown>>): void {
  for (const [key, p] of parts.get(sim) ?? []) if (key in data) p.load(v.parse(p.schema, data[key]));
}

/** Common pieces for slice schemas. */
export const S = {
  num: v.pipe(v.number(), v.finite()),
  int: v.pipe(v.number(), v.integer()),
  /** A stack in a container slot (or null). */
  slot: v.nullable(
    v.object({ item: v.string(), count: v.pipe(v.number(), v.integer(), v.minValue(1)), durability: v.pipe(v.number(), v.finite()) }),
  ),
};
