import * as THREE from 'three';

/** Seconds the halves of a broken weapon lie on the ground before they go. */
const LIFE = 1.4;
const GRAVITY = 9.8;

interface Half {
  o: THREE.Object3D;
  v: THREE.Vector3;
  spin: number;
  age: number;
  floor: number;
}

/**
 * A weapon that breaks in Rook's hand snaps in two and the halves drop (B63). Each half is a copy of
 * the held model with half its parts (the grip end or the head end; a one-piece model is squashed
 * to half its length), thrown a little apart, falling to the ground, then shrinking away.
 */
export class WeaponSnap {
  private readonly halves: Half[] = [];

  /** Drops two halves of `model` (in its current world pose) into `world`, landing at height `floor`. */
  snap(model: THREE.Object3D, world: THREE.Object3D, floor: number): void {
    model.updateWorldMatrix(true, true);
    const parts = model.children.filter((c) => c instanceof THREE.Mesh || c instanceof THREE.Group);
    const mid = parts.reduce((s, c) => s + c.position.y, 0) / Math.max(1, parts.length);
    for (const side of [1, -1]) {
      const half = model.clone();
      half.traverse((o) => o.layers.enable(0)); // the startup crowbar is drawn by the skinned rig, its own meshes never
      model.matrixWorld.decompose(half.position, half.quaternion, half.scale);
      if (parts.length > 1) {
        for (const c of [...half.children]) if ((c.position.y - mid) * side < 0) c.removeFromParent();
      } else half.scale.y *= 0.5;
      half.visible = true;
      world.add(half);
      this.halves.push({ o: half, v: new THREE.Vector3(side * 0.6, 1.4, 0.3 * side), spin: side * 7, age: 0, floor });
    }
  }

  update(dt: number): void {
    for (let i = this.halves.length - 1; i >= 0; i--) {
      const h = this.halves[i];
      if (!h) continue;
      h.age += dt;
      if (h.o.position.y > h.floor + 0.03) {
        h.v.y -= GRAVITY * dt;
        h.o.position.addScaledVector(h.v, dt);
        h.o.rotation.z += h.spin * dt;
      } else h.o.position.y = h.floor + 0.03;
      if (h.age > LIFE - 0.3) h.o.scale.multiplyScalar(Math.max(0, 1 - dt / 0.3));
      if (h.age >= LIFE) {
        h.o.removeFromParent();
        this.halves.splice(i, 1);
      }
    }
  }

  /** Halves still on screen. */
  get count(): number {
    return this.halves.length;
  }
}
