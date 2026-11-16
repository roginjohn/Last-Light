import * as THREE from 'three';
import { broadleaf, BuildKit, bush, deadTree, mud, pine, rock, spentNode } from '../../assets';
import type { BoxCollider } from '../../sim/collision';
import { extractColliders } from '../colliders';
import { disposeObject } from '../dispose';
import { bakeStatic } from '../staticBatch';

type Model = 'pine' | 'broadleaf' | 'dead-tree' | 'bush' | 'rock' | 'mud';
const LIVE: Record<Model, (k: BuildKit, x: number, z: number, s: number) => THREE.Object3D> = {
  pine,
  broadleaf,
  'dead-tree': deadTree,
  bush,
  rock: (k, x, z, s) => rock(k, x, z, s),
  mud: (k, x, z, s) => mud(k, x, z, s),
};

/** What the renderer needs to know about a lootable (the sim's site view). */
export interface NodeView {
  model: string | undefined;
  x: number;
  z: number;
  scale: number;
  state: string;
}

/**
 * Gather nodes on the street (B14): trees, brush and rocks drawn from the scavenging sites, living
 * or spent (a stump, cut stems, rubble). All of them are one baked batch, rebuilt only when a node's
 * state changes (a few times a minute at most), so they cost a handful of draw calls. Each node has
 * its own seed, so it looks the same every time it's rebuilt. Returns the living nodes'
 * colliders (stumps keep the same footprint).
 */
export function createNodeVisuals(
  scene: THREE.Scene,
  sites: readonly NodeView[],
  version: () => number,
  ground: (x: number, z: number) => number = () => 0,
): { colliders: BoxCollider[]; update(): void; dispose(): void } {
  const nodes = sites.flatMap((s, i) => (s.model ? [{ s, i, model: s.model as Model }] : []));
  // One kit for every node, reseeded per node: each looks the same on every rebuild, and they all
  // share materials and the grain texture, so the bake merges them into a few draw calls.
  const kit = new BuildKit('gather-nodes');
  const build = (spentToo: boolean) => {
    const g = new THREE.Group();
    for (const { s, i, model } of nodes) {
      const k = kit.reseed(`node-${i}`);
      const spent = spentToo && s.state === 'spent';
      const o =
        model === 'mud'
          ? mud(k, s.x, s.z, s.scale, spent)
          : spent
            ? spentNode(k, model, s.x, s.z, s.scale)
            : LIVE[model](k, s.x, s.z, s.scale);
      // Wet ground lies on the banks, which dip below the street's level: set it on the ground (B27).
      if (model === 'mud') o.position.y = ground(s.x, s.z);
      g.add(o);
    }
    return g;
  };
  const colliders = extractColliders(build(false));
  let baked: THREE.Group | null = null;
  let seen = -1;
  const rebuild = () => {
    if (baked) {
      scene.remove(baked);
      disposeObject(baked);
    }
    baked = bakeStatic(build(true));
    baked.name = 'gather-nodes';
    scene.add(baked);
  };
  return {
    colliders,
    update() {
      const v = version();
      if (v === seen) return;
      seen = v;
      rebuild();
    },
    dispose() {
      if (baked) {
        scene.remove(baked);
        disposeObject(baked);
      }
    },
  };
}
