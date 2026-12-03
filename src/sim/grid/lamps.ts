import type { Content } from '../../content';
import type { GridBalance } from '../../content/schemas/grid';
import { turn, World } from '../../world';

/** A streetlight (B46): where its head hangs (the light pool's centre) and the zone that powers it. */
export interface Lamp {
  x: number;
  z: number;
  zone: string;
  /** A yard light the grid stands up (no lamp-post prop under it): the render draws its pole. */
  pole?: boolean;
}

/** The lamp's arm reaches this far out from the post (the lamp-post builder's head). */
const ARM = 0.9;

/** Every lamp post standing in a grid zone: hand-placed and kit-placed alike (B31's assembly). */
export function gridLamps(content: Content, zones: GridBalance['zones']): Lamp[] {
  const world = new World(content);
  const out: Lamp[] = [];
  const inside = (a: readonly number[], x: number, z: number) => x >= a[0]! && x <= a[2]! && z >= a[1]! && z <= a[3]!;
  for (const t of world.map.tiles) {
    const zs = zones.filter((zn) => t.maxX > zn.area[0] && t.minX < zn.area[2] && t.maxZ > zn.area[1] && t.minZ < zn.area[3]);
    if (zs.length === 0) continue;
    for (const p of world.propsOf(t)) {
      if (p.kind !== 'lamp-post') continue;
      const zone = zs.find((zn) => inside(zn.area, p.x, p.z));
      if (!zone) continue;
      const arm = turn(ARM, 0, p.rot);
      out.push({ x: p.x + arm.x, z: p.z + arm.z, zone: zone.id });
    }
  }
  for (const zn of zones) for (const l of zn.lights) out.push({ x: l.x, z: l.z, zone: zn.id, pole: true });
  return out;
}

/** Lamps by coarse cell, for "is (x, z) under a lit lamp" each tick. */
export class LampGrid {
  private readonly cells = new Map<number, Lamp[]>();
  constructor(
    lamps: readonly Lamp[],
    private readonly radius: number,
  ) {
    for (const l of lamps) {
      const k = this.key(l.x, l.z);
      const list = this.cells.get(k);
      if (list) list.push(l);
      else this.cells.set(k, [l]);
    }
  }
  private key(x: number, z: number): number {
    return (Math.floor(x / this.radius / 2) + 512) * 4096 + (Math.floor(z / this.radius / 2) + 512);
  }
  /** Whether a lamp within the radius lights (x, z). */
  near(x: number, z: number): boolean {
    const r = this.radius,
      cx = Math.floor(x / r / 2),
      cz = Math.floor(z / r / 2);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const l of this.cells.get((cx + dx + 512) * 4096 + (cz + dz + 512)) ?? [])
          if ((l.x - x) ** 2 + (l.z - z) ** 2 <= r * r) return true;
    return false;
  }
}
