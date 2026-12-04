import * as v from 'valibot';
import type { Content } from '../../content';
import { ROLES, type Role } from '../../content/schemas/survivors';
import type { BaseHandle } from '../base';
import { getCombat } from '../combat';
import type { Inventory } from '../inventory';
import { persist, S } from '../persist';
import { PlayerState, type PlayerHandle } from '../player';
import { getRadio } from '../radio';
import { MOVEMENT_ORDER, type SimContext, type Simulation } from '../simulation';
import { levelOf } from '../base/levelHook';
import { setSurvivorCount } from './hook';
import { getClock } from '../time';
import { dawnWork, type DawnLine, type Survivor } from './dawn';
import { activityOf, jobSpot, type Activity } from './jobs';

declare module '../../core/commands' {
  interface GameCommandMap {
    /** Debug only (`?debug=1`, tests): a survivor of that role joins now (a bunk or not). */
    'survivors/debugJoin': { role: Role };
  }
}

declare module '../../core/events' {
  interface GameEventMap {
    /** A distress call: someone waits at `site` until dusk. */
    'survivors/call': { name: string; role: Role; site: string };
    'survivors/joined': { name: string; role: Role };
    /** Rook reached them without a free bunk. */
    'survivors/refused': { name: string; reason: 'bed' };
    /** Nobody answered by dusk: the caller moved on. */
    'survivors/lost': { name: string };
    'survivors/injured': { name: string };
    /** What each one did overnight (the dawn report's lines). */
    'survivors/dawn': { lines: DawnLine[] };
  }
}

type Mood = 'happy' | 'steady' | 'low' | 'hurt';

export interface SurvivorView extends Readonly<Survivor> {
  bed: boolean;
  mood: Mood;
  /** Their job's share of its effect (1, or `neglect` when hungry, without a bunk or injured). */
  effect: number;
  activity: Activity;
}

interface Waiting {
  name: string;
  role: Role;
  site: string;
  siteName: string;
  x: number;
  z: number;
}

export interface Survivors {
  list(): readonly SurvivorView[];
  /** Bunks standing (capped at the most survivors a base can have). */
  beds(): number;
  cap(): number;
  /** Whoever is waiting at a distress call today, or null. */
  waiting(): Waiting | null;
  /** The caller within reach of (x, z); and why they can't join now. */
  near(x: number, z: number): Waiting | null;
  why(): 'bed' | null;
  progress(): number;
  version(): number;
}

/**
 * Survivors (B40, GAME_PLAN §8.5). A distress call on the morning radio puts someone at one of the
 * drop sites until dusk; Rook holds E beside them and, with a free bunk at home, they come to live
 * at the base. Each has a role and works at it by day (walking to their spot), sleeps in their bunk
 * at night (the guard stands watch), eats from the stash at dawn and does their job's dawn work
 * (`dawn.ts`). Hungry, without a bunk or injured, they do half; they never leave and never die.
 */
export function registerSurvivors(
  sim: Simulation,
  content: Content,
  inventory: Inventory,
  base: BaseHandle,
  player: PlayerHandle,
): Survivors | null {
  const rules = content.balance.survivors;
  if (!rules) return null;
  const rng = sim.rng.fork('survivors');
  const combat = getCombat(sim, content);
  const { Transform: T, Velocity: V } = sim.c;
  const e = player.eid;
  const people: Survivor[] = [];
  let waiting: Waiting | null = null,
    held = 0,
    version = 0;
  const bump = () => version++;
  const sites = content.balance.radio.drop.sites;

  // B51: bunkhouses and the safehouse's second floor are beds too, and decor cheers them up.
  const beds = () => Math.min(rules.cap, levelOf(sim)?.beds(base.standingOf) ?? base.standingOf(rules.bed));
  const neglected = (s: Survivor, i: number) => !s.fed || i >= beds();
  const effectOf = (s: Survivor, i: number) => (neglected(s, i) || s.injured > 0 ? rules.neglect : 1 + (levelOf(sim)?.morale().bonus ?? 0));
  const cheered = () => people.some((p, j) => p.role === 'cook' && !neglected(p, j)) || !!levelOf(sim)?.morale().happy;
  const moodOf = (s: Survivor, i: number): Mood => (s.injured > 0 ? 'hurt' : neglected(s, i) ? 'low' : cheered() ? 'happy' : 'steady');
  const phase = () => getClock(sim)?.phase() ?? 'day';

  const freshName = () => {
    const used = new Set([...people.map((p) => p.name), waiting?.name]);
    const free = rules.names.filter((n) => !used.has(n));
    return free.length ? rng.pick(free) : `${rng.pick(rules.names)} ${people.length + 1}`;
  };
  const freshRole = (): Role => {
    const free = ROLES.filter((r) => !people.some((p) => p.role === r));
    return rng.pick(free.length ? free : [...ROLES]);
  };
  const join = (ctx: SimContext | null, name: string, role: Role) => {
    const i = people.length;
    people.push({ name, role, x: base.home.x + Math.cos(i * 1.7) * 2, z: base.home.z + Math.sin(i * 1.7) * 2, fed: true, injured: 0 });
    bump();
    (ctx?.events ?? sim.events).emit('survivors/joined', { name, role });
    work.refresh();
  };

  // The morning radio: a distress call puts someone at a site until dusk.
  sim.events.on('radio/morning', () => {
    const call = getRadio(sim)
      ?.events()
      .find((x) => x.kind === 'distress');
    const site = call?.kind === 'distress' ? sites.find((s) => s.id === call.site) : undefined;
    if (!site || waiting) return;
    waiting = { name: freshName(), role: freshRole(), site: site.id, siteName: site.name, x: site.x + 2, z: site.z + 2 };
    bump();
    sim.events.emit('survivors/call', { name: waiting.name, role: waiting.role, site: site.id });
  });
  sim.events.on('time/phase', (p) => {
    if (p.phase === 'dusk' && waiting) [waiting] = [null, sim.events.emit('survivors/lost', { name: waiting.name }), bump()];
  });
  // A breach near someone at night can hurt them (never worse than injured).
  sim.events.on('base/wallBroken', (b) => {
    if (phase() !== 'night') return;
    for (const s of people)
      if (s.injured === 0 && Math.hypot(s.x - b.x, s.z - b.z) <= rules.injury.reach && rng.next() < rules.injury.chance) {
        s.injured = rules.injury.days;
        bump();
        sim.events.emit('survivors/injured', { name: s.name });
      }
  });

  const near = (x: number, z: number) => (waiting && Math.hypot(x - waiting.x, z - waiting.z) <= rules.recruit.reach ? waiting : null);
  const why = () => (people.length >= beds() ? ('bed' as const) : null);
  base.claim((x, z) => !!near(x, z));
  let refusedFor = '';

  const recruit = (ctx: SimContext) => {
    const x = T.x[e] ?? 0,
      z = T.z[e] ?? 0;
    const w = near(x, z);
    const s = player.Player.state[e];
    const busy = s === PlayerState.Dodge || s === PlayerState.Attack || player.Player.seated[e];
    if (!w || busy || combat.isDead(e) || !player.Player.interact[e]) return void (held = 0);
    if (why()) {
      if (refusedFor !== w.name) [refusedFor] = [w.name, ctx.events.emit('survivors/refused', { name: w.name, reason: 'bed' })];
      return void (held = 0);
    }
    V.x[e] = V.z[e] = 0;
    held += ctx.dt;
    if (held < rules.recruit.hold) return;
    held = 0;
    waiting = null;
    join(ctx, w.name, w.role);
  };

  /** Everyone walks toward where their job (or their bunk) is right now. */
  const walk = (ctx: SimContext) => {
    const ph = phase();
    people.forEach((s, i) => {
      const spot = jobSpot(base, content, s, i, ph);
      const dx = spot.x - s.x,
        dz = spot.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) return;
      const step = Math.min(d, rules.speed * ctx.dt);
      [s.x, s.z] = [s.x + (dx / d) * step, s.z + (dz / d) * step];
    });
  };

  const view = (s: Survivor, i: number): SurvivorView => ({
    ...s,
    bed: i < beds(),
    mood: moodOf(s, i),
    effect: effectOf(s, i),
    activity: activityOf(base, content, s, i, phase()),
  });
  const work = dawnWork(sim, content, { rules, people, inventory, base, player, effectOf, bump });

  sim.addSystem(
    'survivors',
    (ctx) => {
      for (const c of ctx.commands) if (c.type === 'survivors/debugJoin') join(ctx, freshName(), c.payload.role);
      if (waiting) recruit(ctx);
      walk(ctx);
      work.night(ctx, phase());
    },
    MOVEMENT_ORDER - 3,
  );

  persist(sim, {
    key: 'survivors',
    schema: v.object({
      people: v.array(v.object({ name: v.string(), role: v.picklist(ROLES), x: S.num, z: S.num, fed: v.boolean(), injured: S.int })),
      waiting: v.nullable(v.object({ name: v.string(), role: v.picklist(ROLES), site: v.string() })),
    }),
    save: () => ({
      people: people.map((p) => ({ ...p })),
      waiting: waiting && { name: waiting.name, role: waiting.role, site: waiting.site },
    }),
    load: (d) => {
      people.length = 0;
      people.push(...d.people.slice(0, rules.cap).map((p) => ({ ...p })));
      const site = d.waiting && sites.find((s) => s.id === d.waiting!.site);
      waiting = d.waiting && site ? { ...d.waiting, siteName: site.name, x: site.x + 2, z: site.z + 2 } : null;
      work.refresh();
      bump();
    },
  });

  setSurvivorCount(sim, () => people.length);
  return {
    list: () => people.map(view),
    beds,
    cap: () => rules.cap,
    waiting: () => waiting,
    near,
    why,
    progress: () => Math.min(1, held / rules.recruit.hold),
    version: () => version + beds() * 1000,
  };
}
