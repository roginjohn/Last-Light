import { ZOMBIE_ACTIONS, ZOMBIE_LOCOMOTION } from '../../assets/clips/zombie';
import type { Content } from '../../content';
import type { Simulation } from '../../sim/simulation';
import { zombieVisual } from '../../sim/zombies';
import type { RenderBridge } from '../bridge';
import { createZombieCrowd, CROWD_CLIP, CROWD_TINTS, HeroCrowd, type CrowdArchetype, type CrowdRigBuilder } from '../crowd';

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

/** A late archetype (B45): its rig builder, shirt tints and hero slots; the roster chunk adds them. */
export interface LateArchetype {
  build: CrowdRigBuilder;
  tints: readonly string[];
  heroes: number;
}

interface Crowds {
  visuals: Map<string, HeroCrowd>;
  add(visual: string, late?: LateArchetype): HeroCrowd;
}

const registries = new WeakMap<Simulation, Crowds>();

/** The crowd visual drawing zombies of `visual` (e.g. "walker"), if it's built yet (hit reactions look it up per hit). */
export function zombieCrowd(sim: Simulation, visual: string): HeroCrowd | undefined {
  return registries.get(sim)?.visuals.get(visual);
}

/**
 * Builds the crowds for late archetypes (B45) and registers their zombie kinds: zombies of those
 * types spawned before this ran had no visual and get one from now on.
 */
export function addLateZombieCrowds(bridge: RenderBridge, sim: Simulation, content: Content, late: Record<string, LateArchetype>): void {
  const reg = registries.get(sim);
  if (!reg) return;
  const wanderScale = content.balance.zombies.wanderSpeedScale;
  for (const def of content.zombies.all) {
    const arch = late[def.visual];
    if (!arch) continue;
    const visual = reg.add(def.visual, arch);
    bridge.registerInstanced(zombieVisual(def.id), visual, { clip: CROWD_CLIP.shamble, speed: def.speed * wanderScale, tints: arch.tints });
  }
}

/**
 * Zombie visuals: every zombie type draws through the instanced crowd batch of its `visual`
 * archetype (one draw call each). The ones nearest the player are hero-posed on the CPU: blended
 * clips and heads that turn to look at Rook (B07). Late archetypes (B45) are added by the roster chunk.
 */
export function registerZombieCrowds(
  bridge: RenderBridge,
  sim: Simulation,
  content: Content,
  o: ZombieVisualOptions,
): Map<string, HeroCrowd> {
  const visuals = new Map<string, HeroCrowd>();
  const wanderScale = content.balance.zombies.wanderSpeedScale;
  const { Velocity: V } = sim.c;
  const add = (visual: string, late?: LateArchetype): HeroCrowd => {
    const have = visuals.get(visual);
    if (have) return have;
    const heroes = late?.heroes ?? o.heroes?.[visual as CrowdArchetype] ?? HERO_SLOTS[visual as CrowdArchetype];
    const { batch, rig } = createZombieCrowd(visual, o.capacity ?? 1024, o.shadows, heroes, undefined, late?.build);
    const crowd = new HeroCrowd(batch, rig, {
      maxHeroes: heroes,
      radius: o.heroRadius ?? 12,
      focus: o.focus,
      speedOf: (eid) => Math.hypot(V.x[eid] ?? 0, V.z[eid] ?? 0),
      locomotion: ZOMBIE_LOCOMOTION,
      actions: ZOMBIE_ACTIONS,
      gait: (speed) =>
        speed < 0.15 ? CROWD_CLIP.idle : speed > (ZOMBIE_LOCOMOTION.runFrom ?? 2.4) ? CROWD_CLIP.lurch : CROWD_CLIP.shamble,
    });
    visuals.set(visual, crowd);
    return crowd;
  };
  registries.set(sim, { visuals, add });
  for (const def of content.zombies.all) {
    if (!(def.visual in HERO_SLOTS)) continue; // a late archetype (B45): the roster chunk builds it
    const visual = add(def.visual);
    bridge.registerInstanced(zombieVisual(def.id), visual, {
      clip: CROWD_CLIP.shamble,
      speed: def.speed * wanderScale,
      tints: CROWD_TINTS[def.visual as CrowdArchetype],
    });
  }
  return visuals;
}
