import * as v from 'valibot';
import { persist, S } from '../persist';
import type { Simulation } from '../simulation';
import type { Lure, Tide } from './tide';
import type { TideWork } from './work';

/** Saved (B47): each tide (where, how many, where it's going), the lures, blown bridges, swept tiles, a lit charge. */
export function persistTides(
  sim: Simulation,
  s: {
    tides: Tide[];
    lures: Lure[];
    blown: Set<string>;
    swept: Map<number, number>;
    work: TideWork;
    bodies: { melt(t: Tide): void };
    reroute(): void;
    water(id: string): void;
  },
  clock: { get(): { clock: number; serial: number }; set(c: number, s: number): void },
): void {
  const KINDS = ['firework', 'radio', 'pile', 'alarm', 'horn'] as const;
  const GOALS = ['lure', 'glow', 'home', 'wander'] as const;
  persist(sim, {
    key: 'tides',
    schema: v.object({
      clock: S.num,
      serial: S.int,
      tides: v.array(
        v.object({
          at: v.tuple([S.num, S.num, S.int, S.int]),
          goal: v.nullable(v.tuple([v.picklist(GOALS), S.num, S.num, S.int])),
          flags: v.tuple([v.boolean(), v.boolean(), v.boolean(), v.boolean()]),
          gone: S.num,
          linger: S.num,
        }),
      ),
      lures: v.array(v.tuple([v.picklist(KINDS), S.num, S.num, S.num, S.num, S.int])),
      blown: v.array(v.string()),
      swept: v.array(v.tuple([S.int, S.num])),
      armed: v.nullable(v.tuple([v.string(), S.num])),
    }),
    save: () => ({
      ...clock.get(),
      tides: s.tides.map((t) => ({
        at: [Math.round(t.x * 10) / 10, Math.round(t.z * 10) / 10, t.size, t.from] as [number, number, number, number],
        goal: t.goal ? ([t.goal.kind, t.goal.x, t.goal.z, t.goal.lure] as const) : null,
        flags: [t.spotted, t.camped, t.warned, t.planned] as [boolean, boolean, boolean, boolean],
        gone: t.gone,
        linger: t.linger,
      })),
      lures: s.lures.map((l) => [l.kind, l.x, l.z, l.until, l.pull, l.serial] as const),
      blown: [...s.blown],
      swept: [...s.swept],
      armed: s.work.save(),
    }),
    load: (d) => {
      clock.set(d.clock, d.serial);
      s.tides.forEach((t, i) => {
        s.bodies.melt(t);
        const r = d.tides[i];
        if (!r) return;
        [t.x, t.z, t.size, t.from] = r.at;
        [t.spotted, t.camped, t.warned, t.planned] = r.flags;
        t.gone = r.gone;
        t.linger = r.linger;
        t.path = [];
        t.goal = r.goal ? { kind: r.goal[0], x: r.goal[1], z: r.goal[2], node: -1, lure: r.goal[3] } : null;
      });
      s.lures.length = 0;
      for (const [kind, x, z, until, pull, serial] of d.lures) s.lures.push({ kind, x, z, until, pull, serial });
      for (const id of d.blown) {
        s.blown.add(id);
        s.water(id);
      }
      s.swept.clear();
      for (const [c, day] of d.swept) s.swept.set(c, day);
      s.work.load(d.armed);
      s.reroute();
    },
  });
}
