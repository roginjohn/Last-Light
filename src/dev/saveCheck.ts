import { check } from '../save';
import { migrate } from '../save/migrations';
import { partKeys } from '../sim/persist';
import type { Simulation } from '../sim/simulation';

/**
 * B58 (ADR 0063): checks a raw save of any version against the running game, as loading it would
 * (migrated, the envelope, every slice against its part), without loading it. `unchecked` lists the
 * slices no registered part reads, so a test can tell "fits" from "nothing looked".
 */
export function saveCheck(sim: Simulation, night: string, raw: unknown): { error: string | null; unchecked: string[] } {
  const r = check(sim, raw, { night });
  const known = new Set(partKeys(sim));
  let unchecked: string[] = [];
  try {
    unchecked = Object.keys((migrate(raw).game ?? {}) as object).filter((k) => !known.has(k));
  } catch {
    // check() already says why it can't be read
  }
  return { error: 'error' in r ? r.error : null, unchecked };
}
