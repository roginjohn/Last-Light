import { entityExists } from 'bitecs';
import type { Content } from '../../content';
import { getCombat } from '../combat';
import type { Simulation } from '../simulation';
import { getZombies } from '../zombies';

type NightPhase = 'dusk' | 'wave' | 'gap' | 'dawn';

declare module '../../core/events' {
  interface GameEventMap {
    /** The night moved on: `wave` is 0-based (the wave starting, or the one just survived during a gap). */
    'night/phase': { phase: NightPhase; wave: number; waves: number };
  }
}

export interface NightHandle {
  id: string;
  phase(): NightPhase;
  /** Current (or last) wave, 0-based. */
  wave(): number;
  waves: number;
  /** Seconds left in the current phase (the wave's timeout during a wave; 0 at dawn). */
  timeLeft(): number;
  /** Zombies from the current wave still standing. */
  alive(): number;
  /** Total zombies the night has sent so far. */
  spawned(): number;
}

/**
 * The night director (B10, BUILD_PLAN.md §5.9): dusk to get ready, then each wave from
 * `content/nights/` spawns at the base's spawn points and hunts Rook; a wave ends when it's all dead
 * or after its timeout, then a gap, then the next. At dawn the leftovers lose interest and shamble
 * back where they came from.
 */
export function registerNight(sim: Simulation, content: Content, nightId: string): NightHandle {
  const night = content.nights.get(nightId);
  const base = content.bases.get(night.base);
  const zombies = getZombies(sim, content);
  const combat = getCombat(sim, content);
  let phase: NightPhase = 'dusk';
  let wave = 0;
  let left = night.dusk;
  let total = 0;
  const alive: number[] = [];
  /** Every zombie the night sent and where it came from, for the retreat at dawn. */
  const sent: { eid: number; x: number; z: number }[] = [];

  const enter = (p: NightPhase, w: number, seconds: number) => {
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

  const dawn = () => {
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

  sim.addSystem('night/director', (ctx) => {
    if (phase === 'dawn') return;
    left -= ctx.dt;
    if (phase === 'wave') {
      // Forget the dead as soon as they fall (their ids get recycled once the corpse is cleared).
      for (let i = alive.length - 1; i >= 0; i--) if (combat.isDead(alive[i]!)) alive.splice(i, 1);
      if (alive.length > 0 && left > 0) return;
      if (wave + 1 >= night.waves.length) dawn();
      else enter('gap', wave, night.gap);
      return;
    }
    if (left > 1e-6) return;
    startWave(phase === 'dusk' ? 0 : wave + 1);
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
