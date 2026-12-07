import type * as THREE from 'three';
import type { BuildKit } from '../../assets';
import { heldModel } from '../../assets/builders/held';
import type { Held } from '../../sim/player/held';
import { HandSlot } from './handSlot';
import type { HeldHands } from './player';
import { WeaponSnap } from './weaponSnap';

/**
 * Rook's two hands once the held-item chunk is in (B63): the weapon hand shows what the simulation
 * says he holds, swapping with the lower-and-raise motion; the other hand holds the flashlight
 * while it's on; a weapon that breaks snaps in two.
 */
export class Hands implements HeldHands {
  private readonly hand: HandSlot;
  private readonly offHand: HandSlot;
  private readonly snaps = new WeaponSnap();
  private readonly build = (id: string, grip: Held['grip']) => heldModel(this.kit, id, grip ?? 'blunt');

  constructor(
    private readonly kit: BuildKit,
    grip: THREE.Object3D,
    offGrip: THREE.Object3D,
    startup: Readonly<Record<string, THREE.Object3D>>,
  ) {
    this.hand = new HandSlot(grip, startup);
    this.offHand = new HandSlot(offGrip);
  }

  get shown(): string {
    return this.hand.shown;
  }
  get off(): string {
    return this.offHand.shown;
  }
  get lowered(): number {
    return this.hand.lowered;
  }
  get model(): THREE.Object3D | null {
    return this.hand.model;
  }

  update(dt: number, held: Held, broke: string, floor: number, world: THREE.Object3D): void {
    if (broke) {
      if (this.hand.shown === broke && this.hand.model) this.snaps.snap(this.hand.model, world, floor);
      this.hand.clear();
    }
    this.snaps.update(dt);
    this.hand.update(dt, held.item, held.grip, this.build);
    this.offHand.update(dt, held.off, held.off ? 'light' : null, this.build);
  }
}
