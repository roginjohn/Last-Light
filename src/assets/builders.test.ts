import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { backpack, barricade, barricadeRubble, BuildKit, car, character, house, pine, road, terrain } from './index';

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
const signature = (o: THREE.Object3D): number => {
  let s = 0;
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      const p = (m.geometry as THREE.BufferGeometry).attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i += 7) s += p.getX(i) * 1.3 + p.getY(i) * 2.1 + p.getZ(i) * 0.7;
    }
  });
  return s;
};
const size = (o: THREE.Object3D): THREE.Vector3 => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());

describe('procedural builders', () => {
  it('are deterministic for a seed and vary between seeds', () => {
    expect(signature(pine(new BuildKit(1), 0, 0))).toBe(signature(pine(new BuildKit(1), 0, 0)));
    expect(signature(pine(new BuildKit(1), 0, 0))).not.toBe(signature(pine(new BuildKit(2), 0, 0)));
  });

  it('stay within per-asset triangle budgets', () => {
    const k = new BuildKit('budget');
    expect(tris(house(k, 0, 0, 0, { porch: true }))).toBeLessThan(3000);
    expect(tris(car(k, 0, 0))).toBeLessThan(1200);
    expect(tris(character(k, 'rook').root)).toBeLessThan(2500);
    expect(tris(pine(k, 0, 0))).toBeLessThan(200);
    expect(tris(barricade(k))).toBeLessThan(200);
    expect(tris(barricadeRubble(k))).toBeLessThan(100);
    expect(tris(backpack(k))).toBeLessThan(400);
  });

  it('a barricade spans its length along x, centred on the origin (walls instance it per segment)', () => {
    const s = size(barricade(new BuildKit(3), 2, 1.5));
    expect(s.x).toBeGreaterThan(1.9);
    expect(s.x).toBeLessThan(2.15);
    expect(s.y).toBeCloseTo(1.6, 1);
    expect(s.z).toBeLessThan(0.3);
  });

  it('build to real-world scale', () => {
    const k = new BuildKit('scale');
    const h = size(house(k, 0, 0, 0, { w: 8, d: 6 }));
    expect(h.x).toBeGreaterThan(8);
    expect(h.x).toBeLessThan(10);
    expect(size(car(k, 0, 0)).x).toBeCloseTo(4.3, 0);
    const rook = size(character(k, 'rook').root).y;
    // ~2.1 m to the top of the cap: the approved mockup-16 proportions (slightly heroic for readability at game zoom).
    expect(rook).toBeGreaterThan(1.8);
    expect(rook).toBeLessThan(2.2);
    expect(size(character(k, 'brute').root).y).toBeGreaterThan(rook);
  });

  it('use smooth shading for characters and flat shading for the world (mockup-16 look)', () => {
    const k = new BuildKit('roles');
    const charMats = new Set<THREE.MeshStandardMaterial>();
    character(k, 'walker').root.traverse((m) => m instanceof THREE.Mesh && charMats.add(m.material as THREE.MeshStandardMaterial));
    expect([...charMats].every((m) => !m.flatShading)).toBe(true);
    expect((pine(k, 0, 0).children[1] as THREE.Mesh).material).toHaveProperty('flatShading', true);
  });

  it('exposes named joints for animation', () => {
    const rig = character(new BuildKit('rig'), 'rook');
    expect(rig.legs).toHaveLength(2);
    expect(rig.arms).toHaveLength(2);
    expect(rig.root.userData.character).toBe('rook');
  });

  it('shares materials through the kit cache', () => {
    const k = new BuildKit('cache');
    road(k, 0, 0, 40, 7);
    road(k, 0, 20, 40, 7);
    expect(k.materialCount).toBeLessThan(8);
  });

  it('builds terrain with per-face vertex colours', () => {
    const t = terrain(new BuildKit('t'), { size: 10, segments: 4 });
    expect((t.geometry as THREE.BufferGeometry).attributes.color).toBeDefined();
    expect(tris(t)).toBe(32);
  });
});
