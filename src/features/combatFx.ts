import { hasComponent } from 'bitecs';
import type { FeatureModule } from '../app/featureModule';
import { createCombatFx } from '../render/features/combatFx';
import type { ParticlePool } from '../render/vfx/particles';
import { PlayerState, playerOf } from '../sim/player';
import type { Simulation } from '../sim/simulation';

const DUST = [0.62, 0.55, 0.44] as const;
const SPRAY = [0.82, 0.9, 0.95] as const;

/**
 * Motion VFX (B30 polish): a puff of dust when Rook dodges and behind him while he sprints, and spray
 * when he goes into water and while he swims. Uses the hit particles' pool (one draw for all).
 */
function motionFx(sim: Simulation, particles: ParticlePool): (dt: number) => void {
  const rook = playerOf(sim);
  const T = sim.c.Transform;
  let state = -1,
    band = 0,
    every = 0;
  const puff = (n: number, x: number, z: number, y: number, speed: number, up: number, c: readonly number[], size: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        v = speed * (0.4 + Math.random() * 0.6);
      particles.spawn(
        x,
        y,
        z,
        Math.sin(a) * v,
        up * (0.5 + Math.random()),
        Math.cos(a) * v,
        0.35 + Math.random() * 0.3,
        size,
        c[0] ?? 1,
        c[1] ?? 1,
        c[2] ?? 1,
      );
    }
  };
  /** What to throw up this frame, if anything. */
  const pick = (s: number, w: number, moving: boolean): [number, number, number, number, readonly number[], number] | null => {
    if (w > band) return [12, 0.3, 1.6, 3, SPRAY, 0.07];
    if (w === 0 && s === PlayerState.Dodge && state !== PlayerState.Dodge) return [8, 0.1, 1.4, 0.8, DUST, 0.08];
    if (w === 0 && s === PlayerState.Sprint && every > 0.22) return [2, 0.05, 0.6, 0.6, DUST, 0.06];
    if (w === 2 && moving && every > 0.8) return [5, 0.4, 1, 1.6, SPRAY, 0.06];
    return null;
  };
  return (dt) => {
    if (!rook || dt <= 0) return;
    const e = rook.eid;
    const s = rook.Player.state[e] ?? 0;
    const w = rook.Player.water[e] ?? 0;
    every += dt;
    const p = pick(s, w, Math.hypot(sim.c.Velocity.x[e] ?? 0, sim.c.Velocity.z[e] ?? 0) > 0.3);
    if (p) {
      every = 0;
      puff(p[0], T.x[e] ?? 0, T.z[e] ?? 0, (T.y[e] ?? 0) + p[1], p[2], p[3], p[4], p[5]);
    }
    state = s;
    band = w;
  };
}

export const combatFx: FeatureModule = {
  id: 'combat-fx',
  description: 'Hit feedback (B08): screen shake, hit-stop, blood (Off/Low/Full setting) or dust, decals and damage numbers.',
  defaultEnabled: true,
  install({ sim, content, scene, settings, groundHeight, onFrame, feedback, debugValue }) {
    const overlay = document.createElement('div');
    overlay.id = 'fx-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:4';
    document.body.appendChild(overlay);
    const fx = createCombatFx(scene, content, settings, groundHeight, overlay);
    let hits = 0,
      kills = 0;
    sim.events.on('combat/hit', (e) => {
      hits++;
      if (e.killed && !hasComponent(sim.world, e.target, sim.c.Prey)) kills++; // zombies killed (not Rook going down)
      const tier = content.balance.combat.feedback[e.tier];
      feedback(tier.trauma, tier.hitStop);
      fx.onHit(e);
    });
    // Deaths without a blow (traps, B23): count the kill and play a modest burst — no damage number,
    // no camera shake (the kill may be far off at the wall). Hit deaths already burst via their hit.
    sim.events.on('combat/death', (d) => {
      if (d.cause === 'hit') return;
      if (!hasComponent(sim.world, d.target, sim.c.Prey)) kills++;
      fx.onHit({
        attacker: d.attacker,
        target: d.target,
        damage: 0,
        crit: false,
        killed: true,
        x: d.x,
        z: d.z,
        dirX: 0,
        dirZ: 1,
        tier: 'medium',
        weapon: 'trap',
      });
    });
    const motion = motionFx(sim, fx.particles);
    onFrame((dt, camera) => {
      motion(dt);
      fx.update(dt, camera, overlay.clientWidth, overlay.clientHeight);
    });
    debugValue('combat.hits', () => hits);
    debugValue('combat.kills', () => kills);
    debugValue('fx.particles', () => fx.particles.liveCount);
    debugValue('fx.decals', () => fx.decals.count);
  },
};
