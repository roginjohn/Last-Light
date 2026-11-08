import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges each group's direct mesh children that share a material into one mesh, keeping the group
 * (joint) hierarchy intact so the character can still be animated (B07). Rook goes from 30 to 24
 * meshes; the big win for crowds is the instanced crowd renderer in B05. Returns meshes removed.
 */
export function compactRig(root: THREE.Object3D): number {
  let removed = 0;
  const groups: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) groups.push(o);
  });
  for (const group of groups) {
    const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
    for (const child of group.children) {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material) || child.children.length) continue;
      const list = byMaterial.get(child.material) ?? [];
      list.push(child);
      byMaterial.set(child.material, list);
    }
    for (const [material, meshes] of byMaterial) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((m) => {
        m.updateMatrix();
        const g = (m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrix);
        return g.index ? g.toNonIndexed() : g;
      });
      const merged = mergeGeometries(geos.map(stripExtra), false);
      if (!merged) continue;
      const out = new THREE.Mesh(merged, material);
      out.castShadow = meshes.some((m) => m.castShadow);
      out.receiveShadow = meshes.some((m) => m.receiveShadow);
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      group.add(out);
      removed += meshes.length - 1;
    }
  }
  return removed;
}

function stripExtra(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  g.clearGroups();
  return g;
}
