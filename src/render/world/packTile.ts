import * as THREE from 'three';
import { applyLook, applySway, tagOfName } from '../looks';

/** One baked mesh as plain arrays (B22): crosses from the tile worker without copying (transfer). */
interface PackedMesh {
  name: string;
  attributes: { name: string; array: Float32Array; itemSize: number }[];
  index: Uint32Array | Uint16Array | null;
  material: {
    name: string;
    color: number;
    roughness: number;
    metalness: number;
    emissive: number;
    emissiveIntensity: number;
    side: THREE.Side;
    flatShading: boolean;
    vertexColors: boolean;
    transparent: boolean;
    opacity: number;
  };
  cast: boolean;
  receive: boolean;
  matrix: number[];
  /** Instanced meshes (grass): per-instance matrices and colours, and how many are drawn. */
  instances: { matrices: Float32Array; colors: Float32Array | null; count: number } | null;
}

export interface PackedTile {
  name: string;
  meshes: PackedMesh[];
}

/** Packs a baked tile (`bakeStatic` output) and lists the buffers to transfer. */
export function packTile(root: THREE.Group): { packed: PackedTile; transfer: ArrayBuffer[] } {
  const meshes: PackedMesh[] = [];
  const transfer = new Set<ArrayBuffer>();
  const take = <T extends Float32Array | Uint32Array | Uint16Array>(a: T): T => {
    // A view on part of a bigger buffer can't be transferred alone: copy it out first.
    const own = a.byteOffset === 0 && a.byteLength === a.buffer.byteLength ? a : (a.slice() as T);
    transfer.add(own.buffer as ArrayBuffer);
    return own;
  };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const m = o.material as THREE.MeshStandardMaterial;
    const im = o instanceof THREE.InstancedMesh ? o : null;
    meshes.push({
      name: o.name,
      attributes: Object.entries(g.attributes).map(([name, a]) => ({
        name,
        array: take(Float32Array.from((a as THREE.BufferAttribute).array)),
        itemSize: a.itemSize,
      })),
      index: g.index ? take(g.index.array as Uint32Array | Uint16Array) : null,
      material: {
        name: m.name,
        color: m.color.getHex(),
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissive.getHex(),
        emissiveIntensity: m.emissiveIntensity,
        side: m.side,
        flatShading: m.flatShading,
        vertexColors: m.vertexColors,
        transparent: m.transparent,
        opacity: m.opacity,
      },
      cast: o.castShadow,
      receive: o.receiveShadow,
      matrix: o.matrixWorld.toArray(),
      instances: im
        ? {
            matrices: take(im.instanceMatrix.array.slice(0, im.count * 16) as Float32Array),
            colors: im.instanceColor ? take(im.instanceColor.array.slice(0, im.count * 3) as Float32Array) : null,
            count: im.count,
          }
        : null,
    });
  });
  return { packed: { name: root.name, meshes }, transfer: [...transfer] };
}

/**
 * Rebuilds a packed tile. Materials are new per tile (they're disposed with it); `grain` is the
 * world-surface texture (the worker has no canvas to draw it), added to the "world" role's materials.
 */
export function unpackTile(p: PackedTile, grain: THREE.Texture | null): THREE.Group {
  const out = new THREE.Group();
  out.name = p.name;
  for (const pm of p.meshes) {
    const g = new THREE.BufferGeometry();
    for (const a of pm.attributes) g.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.itemSize));
    if (pm.index) g.setIndex(new THREE.BufferAttribute(pm.index, 1));
    g.computeBoundingSphere();
    const s = pm.material;
    const material = new THREE.MeshStandardMaterial({
      color: s.color,
      roughness: s.roughness,
      metalness: s.metalness,
      emissive: s.emissive,
      emissiveIntensity: s.emissiveIntensity,
      side: s.side,
      flatShading: s.flatShading,
      vertexColors: s.vertexColors,
      transparent: s.transparent,
      opacity: s.opacity,
    });
    material.name = s.name;
    if (grain && s.name.split('|')[1] === 'world') material.map = grain;
    if (pm.name === 'grass')
      applySway(material); // B66: looks (tags travel in the name)
    else applyLook(material, tagOfName(s.name));
    let mesh: THREE.Mesh;
    if (pm.instances) {
      const im = new THREE.InstancedMesh(g, material, Math.max(1, pm.instances.count));
      im.instanceMatrix.array.set(pm.instances.matrices);
      if (pm.instances.colors) im.instanceColor = new THREE.InstancedBufferAttribute(pm.instances.colors, 3);
      im.count = pm.instances.count;
      im.computeBoundingSphere();
      mesh = im;
    } else mesh = new THREE.Mesh(g, material);
    mesh.name = pm.name;
    mesh.castShadow = pm.cast;
    mesh.receiveShadow = pm.receive;
    new THREE.Matrix4().fromArray(pm.matrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    out.add(mesh);
  }
  return out;
}
