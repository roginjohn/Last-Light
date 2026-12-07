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

declare module '../core/events' {
  interface GameEventMap {
    /**
     * A part registered after the save loaded found a slice it can't read (B62): a save from a newer
     * build, played in an older one after a rollback. The slice is kept and saved back unchanged; the
     * part starts fresh.
     */
    'save/sliceKept': { key: string; issue: string };
  }
}

const parts = new WeakMap<Simulation, Map<string, Part<unknown>>>();
/** Slices loaded before their part was registered (a feature that loads after startup, B37): kept until it does. */
const held = new WeakMap<Simulation, Map<string, unknown>>();
/** Slices a late part couldn't read (B62), by key: written back as they came, never over by the part's fresh state. */
const kept = new WeakMap<Simulation, Map<string, { slice: unknown; issue: string }>>();

/** Registers a module's part of the save. One per key. */
export function persist<T>(sim: Simulation, part: Part<T>): void {
  let map = parts.get(sim);
  if (!map) parts.set(sim, (map = new Map()));
  if (map.has(part.key)) throw new Error(`Save part "${part.key}" registered twice`);
  map.set(part.key, part as Part<unknown>);
  // A part registered after the save was loaded gets its slice now (if it still fits its schema).
  const late = held.get(sim);
  if (!late?.has(part.key)) return;
  const slice = late.get(part.key);
  late.delete(part.key);
  const r = v.safeParse(part.schema, slice);
  if (r.success) return part.load(r.output);
  // It doesn't fit (a newer build's slice, after a rollback): keep it whole for that build, say so, start fresh.
  const first = r.issues[0];
  const issue = first ? `${v.getDotPath(first) ?? ''} ${first.message}`.trim() : 'unreadable';
  let unread = kept.get(sim);
  if (!unread) kept.set(sim, (unread = new Map()));
  unread.set(part.key, { slice, issue });
  sim.events.emit('save/sliceKept', { key: part.key, issue });
}

/** Slices kept unread because their late part couldn't read them (B62): key → the first problem. */
export function keptSlices(sim: Simulation): Record<string, string> {
  return Object.fromEntries([...(kept.get(sim) ?? [])].map(([key, k]) => [key, k.issue]));
}

/** The keys of the parts registered so far (tests check that a save has no slice nothing reads). */
export function partKeys(sim: Simulation): string[] {
  return [...(parts.get(sim)?.keys() ?? [])];
}

/** Every registered part's slice, by key. */
export function saveParts(sim: Simulation): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  // Slices still waiting for their part are kept, so saving before it loads loses nothing.
  for (const [key, slice] of held.get(sim) ?? []) out[key] = slice;
  for (const [key, p] of parts.get(sim) ?? []) out[key] = p.save();
  // A slice its part couldn't read goes back as it came, so the build that wrote it gets it whole (B62).
  for (const [key, k] of kept.get(sim) ?? []) out[key] = k.slice;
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
  const map = parts.get(sim) ?? new Map<string, Part<unknown>>();
  for (const [key, p] of map) if (key in data) p.load(v.parse(p.schema, data[key]));
  held.set(sim, new Map(Object.entries(data).filter(([key]) => !map.has(key))));
  kept.delete(sim);
}

/** Common pieces for slice schemas. */
export const S = {
  num: v.pipe(v.number(), v.finite()),
  int: v.pipe(v.number(), v.integer()),
  /** A stack in a container slot (or null). */
  slot: v.nullable(
    v.object({
      item: v.string(),
      count: v.pipe(v.number(), v.integer(), v.minValue(1)),
      durability: v.pipe(v.number(), v.finite()),
      /** A weapon's mods (B50). */
      mods: v.optional(v.array(v.object({ id: v.string(), left: v.optional(v.pipe(v.number(), v.finite())) }))),
    }),
  ),
};
