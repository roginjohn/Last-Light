import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit, character, house, pine } from '../assets';
import { compactRig } from './compactRig';
import { bakeStatic, countTriangles } from './staticBatch';

const meshCount = (o: THREE.Object3D): number => {
  let n = 0;
  o.traverse((m) => m instanceof THREE.Mesh && n++);
  return n;
};

describe('bakeStatic', () => {
  it('merges many meshes into a few draws and keeps every triangle', () => {
    const k = new BuildKit('bake');
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) g.add(house(k, i * 12, 0), pine(k, i * 12, 10));
    const before = meshCount(g),
      trisBefore = countTriangles(g);
    const baked = bakeStatic(g);
    expect(before).toBeGreaterThan(150);
    expect(meshCount(baked)).toBeLessThan(15);
    expect(countTriangles(baked)).toBe(trisBefore);
  });

  it('bakes each material colour into vertex colours', () => {
    const g = new THREE.Group();
    const red = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: '#ff0000' }));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: '#0000ff' }));
    blue.position.x = 3;
    g.add(red, blue);
    const baked = bakeStatic(g);
    expect(baked.children).toHaveLength(1);
    const col = ((baked.children[0] as THREE.Mesh).geometry as THREE.BufferGeometry).attributes.color as THREE.BufferAttribute;
    expect(col.getX(0)).toBeCloseTo(1);
    expect(col.getZ(col.count - 1)).toBeCloseTo(1);
  });

  it('keeps instanced and transparent meshes out of the merge', () => {
    const g = new THREE.Group();
    g.add(new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 3));
    g.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.5 })));
    expect(bakeStatic(g).children).toHaveLength(2);
  });
});

describe('compactRig', () => {
  it('cuts a character’s meshes while keeping its joints and triangles', () => {
    const rig = character(new BuildKit('compact'), 'rook');
    const before = meshCount(rig.root),
      tris = countTriangles(rig.root);
    compactRig(rig.root);
    expect(meshCount(rig.root)).toBeLessThan(before); // 30 → 24 for Rook; parts in one joint rarely share a colour
    expect(countTriangles(rig.root)).toBe(tris);
    expect(rig.arms[1].parent).toBe(rig.torso);
  });
});
