import type * as THREE from 'three';
import { BuildKit, character } from '../../assets';
import type { Content } from '../../content';
import { zombieVisual } from '../../sim/zombies';
import { bakeStatic } from '../staticBatch';

/**
 * Zombie visuals: one pooled character build per zombie type, using the type's `visual` field.
 * Each is baked to a couple of draw calls; B05 replaces this with the instanced crowd renderer.
 */
export function zombieVisualFactories(content: Content, seed = 'zombie-visuals'): [kind: string, make: () => THREE.Object3D][] {
  const kit = new BuildKit(seed);
  return content.zombies.all.map((def) => [zombieVisual(def.id), () => bakeStatic(character(kit, def.visual).root)]);
}
