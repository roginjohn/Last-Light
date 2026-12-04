import * as THREE from 'three';
import { BuildKit } from '../../assets';
import type { Content } from '../../content';

/** What Rook and Scout wear (the save layer's `Look`). */
interface Look {
  rook: string | null;
  scout: string | null;
}

type Cosmetic = NonNullable<Content['balance']['journal']>['cosmetics'][number];
const TAG = 'll-look';

/** A cosmetic's model, built about its joint (Rook's torso or head, Scout's head). */
function build(kit: BuildKit, c: Cosmetic, dog: boolean): THREE.Object3D {
  const g = new THREE.Group();
  g.name = TAG;
  const mesh = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color = c.color) => {
    const m = kit.mesh(geo, color, { castShadow: false });
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  if (dog) {
    // A bandana knotted round Scout's neck, its point hanging under his chin.
    mesh(new THREE.TorusGeometry(0.1, 0.028, 6, 14), 0, 0.03, 0.04).rotation.x = Math.PI / 2 - 0.5;
    mesh(new THREE.ConeGeometry(0.07, 0.12, 3), 0, -0.06, 0.12).rotation.x = Math.PI;
    return g;
  }
  if (c.shape === 'badge') {
    // A round metal badge on the chest (torso space: the front is +z).
    mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 12), 0.1, 0.45, 0.14).rotation.x = Math.PI / 2;
  } else if (c.shape === 'bandana') {
    // A bandana round the neck (head space).
    mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.07, 12, 1, true), 0, 0.02, 0);
    mesh(new THREE.ConeGeometry(0.08, 0.12, 3), 0, -0.03, 0.1).rotation.x = Math.PI;
  } else if (c.shape === 'cap') {
    // A cap over Rook's own, with a brim to the front (head space).
    mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.13, 12), 0, 0.375, 0);
    mesh(new THREE.BoxGeometry(0.24, 0.02, 0.14), 0, 0.32, 0.17);
  }
  return g;
}

interface Rigged {
  rig: { head?: THREE.Object3D; torso?: THREE.Object3D; joints?: Record<string, THREE.Object3D> };
}

/**
 * What Rook and Scout wear (B53): the account's cosmetic for each, put on their rigs (Rook's badge on
 * his chest, a bandana or cap on his head; Scout's bandana at his neck). It changes a look, never a
 * number. Re-applied when the look changes or a rig is rebuilt.
 */
export function createLooks(scene: THREE.Scene, content: Content): { apply(look: Look): void } {
  const kit = new BuildKit('looks');
  const cosmetics = new Map((content.balance.journal?.cosmetics ?? []).map((c) => [c.id, c]));
  const clear = (o: THREE.Object3D | undefined) => {
    if (o) for (const c of [...o.children]) if (c.name === TAG) o.remove(c);
  };
  return {
    apply(look) {
      scene.traverse((o) => {
        const a = o.userData.anim as Rigged | undefined;
        if (!a?.rig) return;
        if (a.rig.joints) {
          const head = a.rig.joints.head;
          clear(head);
          const c = look.scout ? cosmetics.get(look.scout) : undefined;
          if (head && c?.slot === 'scout') head.add(build(kit, c, true));
        } else if (a.rig.head && a.rig.torso) {
          clear(a.rig.head);
          clear(a.rig.torso);
          const c = look.rook ? cosmetics.get(look.rook) : undefined;
          if (c?.slot === 'rook') (c.shape === 'badge' ? a.rig.torso : a.rig.head).add(build(kit, c, false));
        }
      });
    },
  };
}
