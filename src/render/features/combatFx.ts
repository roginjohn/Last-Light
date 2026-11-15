import type * as THREE from 'three';
import type { Settings } from '../../core/settings';
import type { Content } from '../../content';
import { Rng } from '../../core/rng';
import type { HitEvent } from '../../sim/combat';
import { DamageNumbers } from '../vfx/damageNumbers';
import { DecalPool } from '../vfx/decals';
import { ParticlePool } from '../vfx/particles';

const BLOOD = [
  [0.43, 0.04, 0.04],
  [0.54, 0.06, 0.06],
  [0.35, 0.03, 0.03],
] as const;
const DUST = [0.61, 0.57, 0.5] as const;
const POOL = [0.42, 0.03, 0.03] as const;
const SPLAT_TAG = 1;
/** Hit height on a standing body, metres. */
const HIT_Y = 1.15;

export interface CombatFx {
  readonly particles: ParticlePool;
  readonly decals: DecalPool;
  readonly numbers: DamageNumbers | null;
  onHit(e: Readonly<HitEvent>): void;
  update(dt: number, camera: THREE.Camera, width: number, height: number): void;
  dispose(): void;
}

/**
 * Hit and kill effects (B08, GAME_PLAN D3), by the gore setting:
 * - **Full:** blood sprays along the blow; droplets leave splats where they land; kills leave a
 *   spreading pool. Everything fades after a while.
 * - **Low:** a short spray and one small splat; no pools.
 * - **Off:** dust puffs; no blood at all.
 * All pooled: particles, decals and damage numbers are created up front and reused.
 */
export function createCombatFx(
  scene: THREE.Scene,
  content: Content,
  settings: Readonly<Settings>,
  groundHeight: (x: number, z: number) => number,
  overlay: HTMLElement | null,
): CombatFx {
  const rules = content.balance.combat;
  const rng = new Rng('combat-fx');
  const particles = new ParticlePool(512, groundHeight);
  const decals = new DecalPool(128, groundHeight);
  const numbers = overlay ? new DamageNumbers(overlay) : null;
  scene.add(particles.mesh, decals.mesh);

  const spray = (e: Readonly<HitEvent>, count: number, blood: boolean): void => {
    for (let i = 0; i < count; i++) {
      const c = (blood ? BLOOD[i % BLOOD.length] : DUST) ?? DUST;
      const speed = rng.range(1.2, blood ? 3.6 : 1.6);
      const spread = rng.range(-0.6, 0.6);
      const cos = Math.cos(spread),
        sin = Math.sin(spread);
      const dx = e.dirX * cos - e.dirZ * sin,
        dz = e.dirX * sin + e.dirZ * cos;
      particles.spawn(
        e.x + dx * 0.2,
        HIT_Y + rng.range(-0.15, 0.15),
        e.z + dz * 0.2,
        dx * speed,
        rng.range(blood ? 1.2 : 0.6, blood ? 3.2 : 1.4),
        dz * speed,
        rng.range(0.7, 1.3),
        rng.range(blood ? 0.035 : 0.06, blood ? 0.07 : 0.11),
        c[0],
        c[1],
        c[2],
        blood && settings.gore === 'full' && rng.next() < 0.35 ? SPLAT_TAG : 0,
      );
    }
  };

  const onLand = (x: number, z: number, tag: number): void => {
    if (tag !== SPLAT_TAG) return;
    const c = BLOOD[Math.floor(rng.next() * BLOOD.length)] ?? BLOOD[0];
    decals.spawn(x, z, rng.range(0.08, 0.2), c[0], c[1], c[2], 0.05, 25, 8, rng.range(0, Math.PI));
  };

  return {
    particles,
    decals,
    numbers,
    onHit(e) {
      const tier = rules.feedback[e.tier];
      const kill = e.killed ? 1.5 : 1;
      if (settings.gore === 'full') {
        spray(e, Math.round(tier.particles * kill), true);
        if (e.killed)
          decals.spawn(
            e.x + e.dirX * 0.5,
            e.z + e.dirZ * 0.5,
            rng.range(0.6, 0.9),
            POOL[0],
            POOL[1],
            POOL[2],
            1.6,
            40,
            10,
            rng.range(0, Math.PI),
          );
      } else if (settings.gore === 'low') {
        spray(e, Math.max(2, Math.round(tier.particles * 0.35)), true);
        decals.spawn(e.x, e.z, 0.18, BLOOD[0][0], BLOOD[0][1], BLOOD[0][2], 0.05, 20, 6, rng.range(0, Math.PI));
      } else spray(e, 5, false);
      if (settings.damageNumbers && e.damage > 0) numbers?.spawn(e.x, HIT_Y + 0.5, e.z, e.damage, e.crit); // deaths without a blow show no number
    },
    update(dt, camera, width, height) {
      particles.update(dt, onLand);
      decals.update(dt);
      numbers?.update(dt, camera, width, height);
    },
    dispose() {
      particles.mesh.removeFromParent();
      decals.mesh.removeFromParent();
      particles.dispose();
      decals.dispose();
      numbers?.dispose();
    },
  };
}
