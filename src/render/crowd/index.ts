import { BuildKit, character, type CharacterKind, type CharacterRig } from '../../assets';
import { ZOMBIE_CLIPS } from '../../assets/clips/zombie';
import { bakeClips, crowdGeometry } from './bake';
import { CrowdBatch } from './batch';

export { CrowdBatch } from './batch';
export { HeroCrowd } from './heroes';

/** Archetypes built at startup; the late ones (B45: Crawler, Screamer, Bloater, armored) come with the roster chunk. */
export type CrowdArchetype = 'walker' | 'runner' | 'brute' | 'drowned';

/** Shirt colour in crowd builds; those parts take each instance's tint instead. */
const TINT_MARKER = '#ffffff';

/** Builds a crowd-LOD rig whose shirt parts are drawn in `shirt` (the tint marker). */
export type CrowdRigBuilder = (kit: BuildKit, shirt: string) => CharacterRig;

/** Shirt tints per archetype (the hero builder's palette), so a crowd doesn't look cloned. */
export const CROWD_TINTS: Readonly<Record<CrowdArchetype, readonly string[]>> = {
  walker: ['#6E5F78', '#5D6E80', '#7A6A55', '#6A5A4E', '#5E6A52'],
  runner: ['#4F6478', '#5E6A52', '#6A5A4E'],
  brute: ['#7E3D35', '#6B3A33', '#5D4A3A'],
  drowned: ['#45585E', '#3E4F4A', '#4F5A52'],
};

/** Clip indices in every zombie crowd bake. */
export const CROWD_CLIP = { shamble: 0, lurch: 1, idle: 2, claw: 3, bang: 4, dead: 5 } as const;

/**
 * Builds one instanced crowd batch for a zombie archetype: the crowd-LOD character, its geometry
 * and the baked zombie clips. Baking runs at load (about 4 ms per archetype on a desktop CPU; ADR 0006).
 */
export function createZombieCrowd(
  archetype: string,
  capacity: number,
  shadows: boolean,
  heroCapacity = 0,
  seed = 'zombie-crowd',
  build: CrowdRigBuilder = (k, shirt) => character(k, archetype as CharacterKind, { lod: 'crowd', shirt, phase: 0, stride: 0 }),
): { batch: CrowdBatch; rig: CharacterRig } {
  const kit = new BuildKit(`${seed}-${archetype}`);
  const rig = build(kit, TINT_MARKER);
  const bake = bakeClips(rig, ZOMBIE_CLIPS);
  return { batch: new CrowdBatch(crowdGeometry(rig, TINT_MARKER), bake, capacity, shadows, heroCapacity), rig };
}
