import type { Content } from '../../content';
import { action, condition, selector, sequence, Status } from '../ai/bt';
import type { BaseHandle } from '../base';
import type { Combat } from '../combat';
import type { PlayerHandle } from '../player';
import { PlayerState } from '../player';
import type { Scavenge } from '../scavenge';
import type { Found } from '../scavenge/loot';
import type { SimContext, Simulation } from '../simulation';
import type { Zombies } from '../zombies';
import type { ScoutCommand, ScoutMode } from './types';
import type { createSteer } from './steer';

/** Scout's state (B24): one per game, shared by the module and his tree. */
export interface ScoutAgent {
  ctx: SimContext;
  eid: number;
  found: boolean;
  command: ScoutCommand;
  mode: ScoutMode;
  hp: number;
  hunger: number;
  bond: number;
  limping: boolean;
  /** Where Stay leaves him. */
  stay: { x: number; z: number };
  lure: { phase: 'none' | 'go' | 'pull'; targets: number[]; until: number; at: { x: number; z: number }; nextBark: number };
  fetch: { phase: 'none' | 'go' | 'back'; site: number; carry: Found[] };
  /** Sim time when lure and fetch can be used again. */
  ready: { lure: number; fetch: number };
  guard: { nextWarn: number; nextBark: number };
  /** Seconds standing still (he sits down after a while). */
  idle: number;
}

interface Helpers {
  rules: Content['balance']['scout'];
  combat: Combat;
  player: PlayerHandle;
  steer(): ReturnType<typeof createSteer>;
  zombies(): Zombies | undefined;
  base(): BaseHandle | undefined;
  scavenge(): Scavenge | undefined;
  phase(): 'day' | 'dusk' | 'night' | 'dawn';
  lureCount(): number;
  bark(ctx: SimContext, radius: number): void;
  fetchRoll(): Found[];
  give(items: Found[]): void;
  bumped(): void;
}

const SIT_AFTER = 4;

/**
 * Scout's behavior tree (B24, BUILD_PLAN §5.8's trees): limping home comes first, then the command
 * he was given. Lure and fetch run until done and hand him back to Follow.
 */
export function scoutBrain(sim: Simulation, a: ScoutAgent, h: Helpers) {
  const { Transform: T } = sim.c;
  const r = h.rules;
  let now = 0;
  const rook = () => ({ x: T.x[h.player.eid]!, z: T.z[h.player.eid]! });
  const at = () => ({ x: T.x[a.eid]!, z: T.z[a.eid]! });
  const dist = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
  const home = () => h.base()?.home ?? h.player.home;

  /** Walks or runs to (x, z) and sits there after a while; returns whether he's there. */
  const goTo = (x: number, z: number, near = 0.6, run = false): boolean => {
    const d = h.steer().to(x, z, run ? r.run : r.walk, a.ctx.dt);
    if (d > near) {
      a.idle = 0;
      a.mode = run ? 'run' : 'walk';
      return false;
    }
    h.steer().stop();
    a.idle += a.ctx.dt;
    a.mode = a.idle > SIT_AFTER ? 'sit' : 'idle';
    return true;
  };
  const back = (cmd: ScoutCommand = 'follow') => {
    a.command = cmd;
    h.bumped();
  };

  const limpHome = (): Status => {
    const p = home();
    if (h.steer().to(p.x, p.z, r.walk * 0.5, a.ctx.dt) > 1.2) a.mode = 'limp';
    else {
      h.steer().stop();
      a.mode = 'rest';
    }
    return Status.Running;
  };

  const follow = (): Status => {
    const R = rook(),
      S = at();
    const d = dist(R, S);
    // Stay a little behind, on his own side of Rook.
    const k = d > 1e-3 ? r.follow.distance / d : 0;
    const target = { x: R.x + (S.x - R.x) * k, z: R.z + (S.z - R.z) * k };
    const sprinting = h.player.Player.state[h.player.eid] === PlayerState.Sprint;
    goTo(target.x, target.z, 0.5, d > r.follow.leash || (sprinting && d > r.follow.distance + 1));
    return Status.Running;
  };

  const stay = (): Status => {
    goTo(a.stay.x, a.stay.z);
    return Status.Running;
  };

  /** Living zombies near (x, z), nearest first. */
  const zombiesNear = (x: number, z: number, range: number): number[] => {
    const zs = h.zombies();
    if (!zs) return [];
    return h.combat.grid
      .query(x, z, range)
      .filter((e) => e !== a.eid && e !== h.player.eid && !h.combat.isDead(e) && Math.hypot(T.x[e]! - x, T.z[e]! - z) <= range)
      .sort((p, q) => Math.hypot(T.x[p]! - x, T.z[p]! - z) - Math.hypot(T.x[q]! - x, T.z[q]! - z));
  };
  const centroid = (list: number[]) => {
    const live = list.filter((e) => !h.combat.isDead(e));
    if (live.length === 0) return null;
    return { x: live.reduce((s, e) => s + T.x[e]!, 0) / live.length, z: live.reduce((s, e) => s + T.z[e]!, 0) / live.length };
  };
  const endLure = () => {
    const zs = h.zombies();
    if (a.lure.phase === 'pull') for (const e of a.lure.targets) zs?.brain.distract(e, false);
    a.lure = { phase: 'none', targets: [], until: 0, at: { x: 0, z: 0 }, nextBark: 0 };
  };

  /** Lure: run to the nearest zombies, then away past them barking; they follow; then come back. */
  const lure = (): Status => {
    const L = a.lure;
    if (L.phase === 'none') {
      const R = rook();
      const targets = now < a.ready.lure ? [] : zombiesNear(R.x, R.z, r.lure.range).slice(0, h.lureCount());
      if (targets.length === 0) {
        a.ctx.events.emit('scout/nothing', { what: 'lure' });
        back();
        return Status.Success;
      }
      a.lure = { phase: 'go', targets, until: now + r.lure.time, at: { x: 0, z: 0 }, nextBark: now };
      return Status.Running;
    }
    const c = centroid(L.targets);
    if (!c || now > L.until) return finishLure();
    if (L.phase === 'go') {
      if (!goTo(c.x, c.z, 5, true)) return Status.Running;
      // Close: pick the spot past them, away from Rook, and start pulling.
      const R = rook();
      const d = Math.max(dist(R, c), 1e-3);
      L.at = { x: c.x + ((c.x - R.x) / d) * r.lure.distance, z: c.z + ((c.z - R.z) / d) * r.lure.distance };
      L.phase = 'pull';
      for (const e of L.targets) h.zombies()?.brain.distract(e, true);
      a.ctx.events.emit('scout/lure', { count: L.targets.length });
    }
    if (now >= L.nextBark) {
      L.nextBark = now + r.lure.barkEvery;
      h.bark(a.ctx, r.lure.noise);
    }
    // Stay just ahead of them: wait (barking) when they fall behind, trot on when they're close.
    const lag = Math.min(
      ...L.targets.filter((e) => !h.combat.isDead(e)).map((e) => Math.hypot(T.x[e]! - T.x[a.eid]!, T.z[e]! - T.z[a.eid]!)),
    );
    if (lag > 6) {
      h.steer().stop();
      a.mode = 'bark';
      return Status.Running;
    }
    if (goTo(L.at.x, L.at.z, 1.5, lag < 2.5)) return finishLure();
    return Status.Running;
  };
  const finishLure = (): Status => {
    endLure();
    a.ready.lure = now + r.lure.cooldown;
    back();
    return Status.Success;
  };

  /** Fetch: run to the nearest site that isn't spent, bring back one find. */
  const fetch = (): Status => {
    const F = a.fetch;
    const sc = h.scavenge();
    if (F.phase === 'none') {
      const S = at();
      let best = -1,
        bestD = r.fetch.range;
      sc?.sites.forEach((s, i) => {
        const d = Math.hypot(s.x - S.x, s.z - S.z);
        if (s.state !== 'spent' && d <= bestD) [best, bestD] = [i, d];
      });
      if (best < 0 || now < a.ready.fetch) {
        a.ctx.events.emit('scout/nothing', { what: 'fetch' });
        back();
        return Status.Success;
      }
      a.fetch = { phase: 'go', site: best, carry: [] };
      return Status.Running;
    }
    if (F.phase === 'go') {
      const s = sc?.sites[F.site];
      if (!s || goTo(s.x, s.z, 1.3, true)) {
        F.carry = h.fetchRoll();
        F.phase = 'back';
      }
      return Status.Running;
    }
    const R = rook();
    if (!goTo(R.x, R.z, 1.6, true)) return Status.Running;
    h.give(F.carry);
    a.ctx.events.emit('scout/fetched', { items: F.carry });
    a.fetch = { phase: 'none', site: -1, carry: [] };
    a.ready.fetch = now + r.fetch.cooldown;
    back();
    return Status.Success;
  };

  /** Guard: at dusk and night, inside the weakest *standing* wall (never in a breach, where the horde pours through), barking when zombies come; by day, at home. */
  const guard = (): Status => {
    const base = h.base();
    if (!base) return follow();
    const night = h.phase() === 'night' || h.phase() === 'dusk';
    const w = night ? base.weakest(true) : -1;
    const b = w >= 0 ? base.walls.box[w] : undefined;
    let post = base.home;
    if (b) {
      const dx = base.home.x - b.x,
        dz = base.home.z - b.z;
      const d = Math.max(Math.hypot(dx, dz), 1e-3);
      post = { x: b.x + (dx / d) * 1.6, z: b.z + (dz / d) * 1.6 };
    }
    const there = goTo(post.x, post.z, 0.8, dist(at(), post) > 6);
    if (!there || !b) return Status.Running;
    const coming = zombiesNear(b.x, b.z, r.guard.range).length;
    if (coming === 0) return Status.Running;
    if (now >= a.guard.nextBark) {
      a.guard.nextBark = now + 1.5;
      h.bark(a.ctx, r.guard.noise);
    }
    a.mode = 'bark';
    if (now >= a.guard.nextWarn) {
      a.guard.nextWarn = now + r.guard.warnEvery;
      const dx = b.x - base.home.x,
        dz = b.z - base.home.z;
      const side = Math.abs(dx) >= Math.abs(dz) ? (dx >= 0 ? 'east' : 'west') : dz >= 0 ? 'south' : 'north';
      a.ctx.events.emit('scout/warn', { side, count: coming });
    }
    return Status.Running;
  };

  const is = (cmd: ScoutCommand) => condition<null>(cmd, () => a.command === cmd);
  const tree = selector<null>('scout', [
    sequence('hurt', [condition('limping', () => a.limping), action('limp home', limpHome)]),
    sequence('lure', [is('lure'), action('lure', lure)]),
    sequence('fetch', [is('fetch'), action('fetch', fetch)]),
    sequence('guard', [is('guard'), action('guard', guard)]),
    sequence('stay', [is('stay'), action('stay', stay)]),
    action('follow', follow),
  ]);

  return {
    tick(t: number) {
      now = t;
      tree.tick(null);
    },
    /** A new command or a bad hurt: a lure lets go of its zombies; a fetch drops what it carried. */
    abort() {
      endLure();
      a.fetch = { phase: 'none', site: -1, carry: [] };
    },
  };
}
