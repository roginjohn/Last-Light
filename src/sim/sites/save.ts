import * as v from 'valibot';
import { entityExists } from 'bitecs';
import { persist, S } from '../persist';
import type { Simulation } from '../simulation';
import type { SiteRun } from './layout';

/**
 * Saved (B48): per site, the points used, doors opened and barred, residents killed, rooms seen,
 * and whether its goal is done. Residents standing when the game saved come back from the site
 * (they're not entities in the save).
 */
export function persistSites(sim: Simulation, runs: SiteRun[], loaded: () => void): void {
  const ints = v.array(S.int);
  persist(sim, {
    key: 'sites',
    schema: v.array(v.object({ id: v.string(), used: ints, opened: ints, barred: ints, killed: ints, seen: ints, done: v.boolean() })),
    save: () =>
      runs.map((s) => ({
        id: s.def.id,
        used: [...s.used],
        opened: [...s.opened],
        barred: [...s.barred],
        killed: [...s.killed],
        seen: [...s.seen],
        done: s.done,
      })),
    load: (d) => {
      for (const s of runs) {
        const r = d.find((x) => x.id === s.def.id);
        for (const eid of s.members.values()) if (entityExists(sim.world, eid)) sim.despawn(eid);
        s.members.clear();
        s.used = new Set(r?.used ?? []);
        s.opened = new Set(r?.opened ?? []);
        s.barred = new Set(r?.barred ?? []);
        s.killed = new Set(r?.killed ?? []);
        s.seen = new Set(r?.seen ?? []);
        s.done = r?.done ?? false;
      }
      loaded();
    },
  });
}
