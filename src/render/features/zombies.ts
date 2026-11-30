import { ZOMBIE_ACTIONS, ZOMBIE_LOCOMOTION } from '../../assets/clips/zombie';
import type { Content } from '../../content';
import type { Simulation } from '../../sim/simulation';
import { zombieVisual } from '../../sim/zombies';
import type { RenderBridge } from '../bridge';
import { createZombieCrowd, CROWD_CLIP, CROWD_TINTS, HeroCrowd, type CrowdArchetype } from '../crowd';

export interface ZombieVisualOptions {
  shadows: boolean;
  /** Where hero zombies cluster (the player), or null. */
  focus(): { x: number; z: number } | null;
  capacity?: number;
  /** CPU-posed zombies per archetype near the player (B07). Default HERO_SLOTS: ~16 in all, as planned. */
  heroes?: Partial<Record<CrowdArchetype, number>>;
  heroRadius?: number;
}

/**
 * Hero slots per archetype, ~16 in total (BUILD_PLAN.md §5.3), weighted to how common each type is.
 * 48 heroes measured 0.63 ms/frame of CPU on the dev machine; 16 keeps it near 0.2 ms.
 */
const HERO_SLOTS: Record<CrowdArchetype, number> = { walker: 10, runner: 3, brute: 3, drowned: 3 };

/**
 * Zombie visuals: every zombie type draws through the instanced crowd batch of its `visual`
 * archetype (one draw call each). The ones nearest the player are hero-posed on the CPU: blended
 * clips and heads that turn to look at Rook (B07).
 */
export function registerZombieCrowds(
  bridge: RenderBridge,
  sim: Simulation,
  content: Content,
  o: ZombieVisualOptions,
): Map<CrowdArchetype, HeroCrowd> {
  const visuals = new Map<CrowdArchetype, HeroCrowd>();
  const wanderScale = content.balance.zombies.wanderSpeedScale;
  const { Velocity: V } = sim.c;
  for (const def of content.zombies.all) {
    let visual = visuals.get(def.visual);
    if (!visual) {
      const heroes = o.heroes?.[def.visual] ?? HERO_SLOTS[def.visual];
      const { batch, rig } = createZombieCrowd(def.visual, o.capacity ?? 1024, o.shadows, heroes);
      visual = new HeroCrowd(batch, rig, {
        maxHeroes: heroes,
        radius: o.heroRadius ?? 12,
        focus: o.focus,
        speedOf: (eid) => Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0),
        locomotion: ZOMBIE_LOCOMOTION,
        actions: ZOMBIE_ACTIONS,
        gait: (speed) =>
          speed < 0.15 ? CROWD_CLIP.idle : speed > (ZOMBIE_LOCOMOTION.runFrom ?? 2.4) ? CROWD_CLIP.lurch : CROWD_CLIP.shamble,
      });
      visuals.set(def.visual, visual);
    }
    bridge.registerInstanced(zombieVisual(def.id), visual, {
      clip: CROWD_CLIP.shamble,
      speed: def.speed * wanderScale,
      tints: CROWD_TINTS[def.visual],
    });
  }
  return visuals;
}
