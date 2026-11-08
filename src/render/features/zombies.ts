import type { Content } from '../../content';
import { zombieVisual } from '../../sim/zombies';
import type { RenderBridge } from '../bridge';
import { createZombieCrowd, CROWD_CLIP, CROWD_TINTS, type CrowdArchetype, type CrowdBatch } from '../crowd';

/**
 * Zombie visuals (B05): every zombie type draws through the instanced crowd batch of its `visual`
 * archetype, one draw call per archetype however many zombies there are. Close-up hero posing
 * arrives with the animation system in B07.
 */
export function registerZombieCrowds(
  bridge: RenderBridge,
  content: Content,
  shadows: boolean,
  capacity = 1024,
): Map<CrowdArchetype, CrowdBatch> {
  const batches = new Map<CrowdArchetype, CrowdBatch>();
  const wanderScale = content.balance.zombies.wanderSpeedScale;
  for (const def of content.zombies.all) {
    let batch = batches.get(def.visual);
    if (!batch) {
      batch = createZombieCrowd(def.visual, capacity, shadows);
      batches.set(def.visual, batch);
    }
    bridge.registerInstanced(zombieVisual(def.id), batch, {
      clip: CROWD_CLIP.shamble,
      speed: def.speed * wanderScale,
      tints: CROWD_TINTS[def.visual],
    });
  }
  return batches;
}
