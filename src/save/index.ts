import * as v from 'valibot';
import { checkParts, loadParts, saveParts } from '../sim/persist';
import type { Simulation } from '../sim/simulation';
import { decode, encode } from './codec';
import { SAVE_VERSION, SaveFileSchema, type SaveFile } from './format';
import { migrate } from './migrations';
import type { SaveBackend } from './storage';

export { SAVE_VERSION, type SaveFile } from './format';
export { idbBackend, memoryBackend, type SaveBackend } from './storage';

/** What a save is for: the world it was made in. A save only loads into the same night setup (base and map). */
export interface World {
  night: string;
  /** Kept in the file for reference; the world's state comes from the save (the random state included). */
  seed: string | number;
  day: number;
}

/** Everything about the game right now, as a save file (B21, ADR 0024). */
export function capture(sim: Simulation, world: World): SaveFile {
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    night: world.night,
    seed: world.seed,
    day: world.day,
    tick: sim.tick,
    rng: sim.rng.state(),
    game: saveParts(sim),
  };
}

/**
 * Reads raw save data (from a file or storage): migrates it to this version, then checks the
 * envelope and every slice against the running sim's parts. Returns the save, or why it can't load.
 */
export function check(sim: Simulation, raw: unknown, world: Pick<World, 'night'>): { file: SaveFile } | { error: string } {
  try {
    const r = v.safeParse(SaveFileSchema, migrate(raw));
    if (!r.success) return { error: `bad save: ${r.issues.map((i) => `${v.getDotPath(i) ?? ''} ${i.message}`).join('; ')}` };
    const file = r.output;
    if (file.night !== world.night) return { error: 'a save from another world' };
    const issues = checkParts(sim, file.game);
    return issues.length ? { error: `bad save: ${issues.slice(0, 5).join('; ')}` } : { file };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Puts a checked save into the sim, before its first step: the tick, the random state, every slice. */
export function restore(sim: Simulation, file: SaveFile): void {
  sim.restoreTick(file.tick);
  sim.rng.setState(file.rng);
  loadParts(sim, file.game);
}

export type Loaded =
  { from: 'main' | 'backup'; file: SaveFile; problem: string | null } | { from: null; file: null; problem: string | null };

/**
 * The save store (B21, BUILD_PLAN §5.16): one slot with a backup.
 * - `write` encodes (gzip) and writes atomically: the slot's last save becomes the backup.
 * - `load` tries the main save, then the backup if the main one is unreadable, from another
 *   version this build can't migrate, or fails its checks; it says what went wrong.
 */
export class SaveStore {
  /** The main save failed to load (the backup did): the next write must keep the backup, not the bad one. */
  private mainBad = false;

  constructor(private readonly backend: SaveBackend) {}

  async write(file: SaveFile): Promise<void> {
    await this.backend.write(await encode(file), this.mainBad);
    this.mainBad = false;
  }

  async load(sim: Simulation, world: Pick<World, 'night'>): Promise<Loaded> {
    let problem: string | null = null;
    for (const from of ['main', 'backup'] as const) {
      const bytes = await this.backend.read(from);
      if (!bytes) continue;
      let raw: unknown;
      try {
        raw = await decode(bytes);
      } catch {
        problem ??= `the ${from} save is damaged`;
        this.mainBad ||= from === 'main';
        continue;
      }
      const r = check(sim, raw, world);
      if ('file' in r) return { from, file: r.file, problem };
      problem ??= `the ${from} save: ${r.error}`;
      this.mainBad ||= from === 'main';
    }
    return { from: null, file: null, problem };
  }

  clear(): Promise<void> {
    return this.backend.clear();
  }
}

/** A save as a file to keep (export): plain, readable JSON. */
export function exportText(file: SaveFile): string {
  return JSON.stringify(file);
}

/** A file picked to import: JSON, or a gzip save. Throws if it's neither. */
export async function importBytes(bytes: Uint8Array): Promise<unknown> {
  return decode(bytes);
}
