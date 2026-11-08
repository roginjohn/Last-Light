import { entityExists } from 'bitecs';
import type { Content } from '../../content';
import { getCombat } from '../combat';
import type { Simulation } from '../simulation';
import { registerClock } from '../time';
import { getZombies } from '../zombies';

/** waiting (day/dusk) → wave ⇄ gap → clear (all waves done, night goes on) → dawn → waiting… */
type NightState = 'waiting' | 'wave' | 'gap' | 'clear' | 'dawn';

declare module '../../core/events' {
  interface GameEventMap {
    /** The night moved on: `wave` is 0-based (the wave starting, or the one just survived during a gap). */
    'night/phase': { phase: NightState; wave: number; waves: number };
  }
}

export interface NightHandle {
  id: string;
  phase(): NightState;
  /** Current (or last) wave, 0-based. */
  wave(): number;
  waves: number;
  /** Seconds left in a wave (its timeout) or a gap; 0 otherwise. */
  timeLeft(): number;
  /** Zombies from the current wave still standing. */
  alive(): number;
  /** Total zombies the night has sent so far. */
  spawned(): number;
}

/**
 * The night director (B10, driven by the clock since B12; BUILD_PLAN.md §5.9). At nightfall each
 * wave from `content/nights/` spawns at the base's spawn points and hunts Rook; a wave ends when
 * it's all dead or after its timeout, then a gap, then the next. Once the waves are done the night
 * is quiet until dawn. At dawn the leftovers lose interest and shamble back where they came from;
 * the next night starts over (night scaling arrives with the night director proper in B19).
 */
export function registerNight(sim: Simulation, content: Content, nightId: string): NightHandle {
  const night = content.nights.get(nightId);
  const base = content.bases.get(night.base);
  const zombies = getZombies(sim, content);
  const combat = getCombat(sim, content);
  const clock = registerClock(sim, content); // the clock drives the night (time/phase events)
  let phase: NightState = 'waiting';
  let wave = 0;
  let left = 0;
  let total = 0;
  const alive: number[] = [];
  /** Every zombie the night sent and where it came from, for the retreat at dawn. */
  const sent: { eid: number; x: number; z: number }[] = [];

  const enter = (p: NightState, w: number, seconds: number) => {
    phase = p;
    wave = w;
    left = seconds;
    sim.events.emit('night/phase', { phase: p, wave: w, waves: night.waves.length });
  };

  const startWave = (w: number) => {
    const def = night.waves[w]!;
    alive.length = 0;
    for (const s of def.spawns) {
      const point = base.spawnPoints.find((p) => p.id === s.point)!;
      for (let i = 0; i < s.count; i++) {
        const a = sim.rng.range(-Math.PI, Math.PI),
          r = Math.sqrt(sim.rng.next()) * point.radius;
        const eid = zombies.spawn(s.zombie, point.x + Math.sin(a) * r, point.z + Math.cos(a) * r, point.radius);
        zombies.brain.alert(eid);
        alive.push(eid);
        sent.push({ eid, x: point.x, z: point.z });
        total++;
      }
    }
    enter('wave', w, def.timeout);
  };

  const standDown = () => {
    for (const s of sent) {
      if (!entityExists(sim.world, s.eid) || combat.isDead(s.eid)) continue;
      zombies.brain.reset(s.eid);
      zombies.Zombie.homeX[s.eid] = s.x;
      zombies.Zombie.homeZ[s.eid] = s.z;
    }
    sent.length = 0;
    alive.length = 0;
    enter('dawn', wave, 0);
  };

  sim.events.on('time/phase', (e) => {
    if (e.phase === 'night' && phase === 'waiting') startWave(0);
    else if (e.phase === 'dawn' && phase !== 'waiting') standDown();
    else if (e.phase === 'day') enter('waiting', 0, 0);
  });

  // Registered with the night already under way (e.g. `?time=night`): the waves start now.
  if (clock.phase() === 'night') startWave(0);

  sim.addSystem('night/director', (ctx) => {
    if (phase !== 'wave' && phase !== 'gap') return;
    left -= ctx.dt;
    if (phase === 'wave') {
      // Forget the dead as soon as they fall (their ids get recycled once the corpse is cleared).
      for (let i = alive.length - 1; i >= 0; i--) if (combat.isDead(alive[i]!)) alive.splice(i, 1);
      if (alive.length > 0 && left > 0) return;
      if (wave + 1 >= night.waves.length) enter('clear', wave, 0);
      else enter('gap', wave, night.gap);
      return;
    }
    if (left <= 1e-6) startWave(wave + 1);
  });

  return {
    id: night.id,
    phase: () => phase,
    wave: () => wave,
    waves: night.waves.length,
    timeLeft: () => Math.max(0, left),
    alive: () => alive.length,
    spawned: () => total,
  };
}
