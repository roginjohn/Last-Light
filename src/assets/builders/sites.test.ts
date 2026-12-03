import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { planOf } from '../../core/siteLayout';
import { BuildKit } from '../kit';
import { siteDoor, siteFurniture } from './siteFurniture';
import { siteBuilding } from './sites';

const tris = (o: THREE.Object3D): number => {
  let n = 0;
  o.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      const g = m.geometry as THREE.BufferGeometry;
      n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    }
  });
  return n;
};
const size = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
/** Three rooms in a row, a front door, two inner doors. */
const PLAN = planOf({ w: 20, d: 8, rooms: [0, 0, 8, 8, 8, 0, 14, 8, 14, 0, 20, 8], doors: [20, 4, 1, 1.6, 8, 4, 1, 1.4, 14, 4, 1, 1.4] });

describe('signature site builders (B48)', () => {
  it('builds the plan to scale, the same for a seed, with a cut-away roof and a collider per wall run', () => {
    if (!PLAN) throw new Error('plan');
    const a = siteBuilding(new BuildKit('s'), 0, 0, 0, PLAN);
    const s = size(a);
    expect(s.x).toBeGreaterThan(20);
    expect(s.x).toBeLessThan(21.5);
    expect(s.z).toBeGreaterThan(8);
    expect(s.y).toBeGreaterThan(3.4);
    expect(tris(a)).toBe(tris(siteBuilding(new BuildKit('s'), 0, 0, 0, PLAN)));
    expect(tris(a)).toBeLessThan(2500);
    const roof = a.children.find((c) => c.userData.cutaway);
    expect(roof?.userData.cutaway).toEqual({ hw: 10, hd: 4 });
    // Walls: north and south runs, the west wall, the east wall either side of the front door, two inner walls cut by their doors.
    expect((a.userData.colliders as unknown[]).length).toBe(2 + 1 + 2 + 4);
  });

  it('furniture and door leaves stay small and to scale', () => {
    const k = new BuildKit('f');
    for (const m of ['desk', 'cabinet', 'locker', 'breaker', 'console', 'cot'] as const) {
      const f = siteFurniture(k, m);
      expect(tris(f), m).toBeLessThan(400);
      expect(size(f).y, m).toBeLessThan(2.2);
    }
    expect(size(siteDoor(k, 'key', 1.4)).x).toBeCloseTo(1.4, 1);
    expect(size(siteDoor(k, 'shutter', 1.4)).y).toBeGreaterThan(2);
  });
});
