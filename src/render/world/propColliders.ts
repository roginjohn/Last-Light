import * as THREE from 'three';
import type { BuildKit } from '../../assets';
import type { PropKind } from '../../content/schemas';
import type { BoxCollider } from '../../sim/collision';
import { turn, type Placed } from '../../world';
import { extractColliders } from '../colliders';
import { buildProp } from './kitProps';

/** Builders that turn their model themselves (or are round): the prop's yaw doesn't turn their footprint. */
const OWN_TURN = new Set<PropKind>([
  'barrel',
  'tire',
  'trash',
  'debris',
  'rain-tank',
  'fire-pit',
  'water-tower',
  'pine',
  'broadleaf',
  'dead-tree',
  'bush',
  'rock',
]);
/** Builders that grow with the prop's scale. */
const SIZED = new Set<PropKind>(['pine', 'broadleaf', 'dead-tree', 'bush', 'rock', 'debris', 'reeds']);

/** Gives every geometry under `root` back (props built only for their footprints). */
function dropGeometry(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}

/**
 * Props' colliders without building every prop (B31): a prop's footprint depends only on its kind
 * and options (and its scale, for things that grow), so each distinct prop is built once at the
 * origin and its boxes are moved, turned and scaled into place for every copy. 144 tiles of trees
 * and houses come out in milliseconds instead of seconds. Power lines name world positions in
 * their options, so they're built where they stand.
 */
export class PropColliders {
  private readonly cache = new Map<string, BoxCollider[]>();

  constructor(private readonly k: BuildKit) {}

  of(p: Placed): BoxCollider[] {
    if (p.kind === 'power-line') return this.build(p);
    const sized = SIZED.has(p.kind);
    const key = `${p.kind}|${JSON.stringify(p.o)}`;
    let local = this.cache.get(key);
    if (!local) {
      local = this.build({ ...p, x: 0, z: 0, rot: 0, scale: 1 });
      this.cache.set(key, local);
    }
    const rot = OWN_TURN.has(p.kind) ? 0 : p.rot;
    const s = sized ? p.scale : 1;
    return local.map((b) => {
      const at = turn(b.x * s, b.z * s, rot);
      return { x: p.x + at.x, z: p.z + at.z, hw: b.hw * s, hd: b.hd * s, rot: b.rot + rot };
    });
  }

  private build(p: Placed): BoxCollider[] {
    const o = buildProp(this.k, p);
    const boxes = extractColliders(o);
    dropGeometry(o);
    return boxes;
  }
}
