import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { attachItem, BuildKit, character, crowbar } from '../assets';
import { dog as dogRig } from '../assets/builders/dog';
import { skinRig } from './skinnedRig';

/** Meshes a camera on the default layer would draw. */
function drawn(root: THREE.Object3D): THREE.Mesh[] {
  const camera = new THREE.Layers();
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.layers.test(camera)) out.push(o);
  });
  return out;
}
const triangles = (meshes: THREE.Mesh[]) =>
  meshes.reduce((n, m) => n + ((m.geometry as THREE.BufferGeometry).index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);

/** A part's matrix as the shader reads it back from the texture. */
function partMatrix(mesh: THREE.Mesh, part: number): THREE.Matrix4 {
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: '', fragmentShader: '' };
  (mesh.material as THREE.Material).onBeforeCompile(shader as never, null as never);
  const data = (shader.uniforms.uRigParts?.value as THREE.DataTexture).image.data as Float32Array;
  // Three rows of four (row-major), as the shader reads them; the last row is 0 0 0 1.
  const rows = [...data.subarray(part * 12, part * 12 + 12), 0, 0, 0, 1];
  return new THREE.Matrix4().fromArray(rows).transpose();
}

describe('skinRig', () => {
  it('draws Rook (with his crowbar) in a few meshes with the same triangles, keeping the joints', () => {
    const rig = character(new BuildKit('skin'), 'rook');
    attachItem(rig, 'weaponHand', crowbar(new BuildKit('skin')));
    const before = drawn(rig.root);
    const skinned = skinRig(rig.root);
    const after = drawn(rig.root);
    expect(before.length).toBeGreaterThan(20);
    expect(after.length).toBeLessThanOrEqual(3);
    expect(after).toEqual([...skinned.meshes]);
    expect(skinned.parts).toBe(before.length);
    expect(triangles(after)).toBe(triangles(before));
    expect(rig.arms[1].parent).toBe(rig.torso); // the joints are still there to pose
    expect(after.every((m) => m.castShadow && m.customDepthMaterial)).toBe(true);
  });

  it('draws Scout in a few meshes', () => {
    const rig = dogRig(new BuildKit('skin-dog'));
    const before = drawn(rig.root).length;
    skinRig(rig.root);
    expect(before).toBeGreaterThan(12);
    expect(drawn(rig.root).length).toBeLessThanOrEqual(3);
  });

  it('follows the pose: each part gets its transform relative to the root; a hidden joint collapses its parts', () => {
    const root = new THREE.Group();
    const joint = new THREE.Group();
    joint.position.set(0, 1, 0);
    const material = new THREE.MeshStandardMaterial({ color: '#884422' });
    const a = new THREE.Mesh(new THREE.BoxGeometry(), material);
    const b = new THREE.Mesh(new THREE.BoxGeometry(), material);
    b.position.set(0.5, 0, 0);
    joint.add(b);
    root.add(a, joint);
    root.position.set(40, 0, 7); // where the model stands doesn't matter: parts are relative to it
    const skinned = skinRig(root);
    const mesh = skinned.meshes[0];
    if (!mesh) throw new Error('no merged mesh');
    expect(skinned.meshes).toHaveLength(1);
    expect(mesh.geometry.getAttribute('color').getX(0)).toBeCloseTo(new THREE.Color('#884422').r);

    joint.rotation.z = Math.PI / 2;
    skinned.update();
    const want = new THREE.Matrix4().makeTranslation(0, 1, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
    want.multiply(new THREE.Matrix4().makeTranslation(0.5, 0, 0));
    const got = partMatrix(mesh, 1);
    got.elements.forEach((v, i) => expect(v).toBeCloseTo(want.elements[i] ?? NaN, 5));
    expect(new THREE.Vector3().applyMatrix4(partMatrix(mesh, 0)).length()).toBe(0);

    joint.visible = false;
    skinned.update();
    expect(
      partMatrix(mesh, 1)
        .elements.slice(0, 12)
        .every((v) => v === 0),
    ).toBe(true);
    expect(partMatrix(mesh, 0).elements[0]).toBe(1);
  });

  it('leaves sprites and see-through parts drawing as before', () => {
    const root = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.4 }));
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), glass, new THREE.Sprite());
    const skinned = skinRig(root);
    expect(skinned.parts).toBe(1);
    expect(drawn(root)).toContain(glass);
  });
});
