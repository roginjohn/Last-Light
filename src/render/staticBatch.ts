import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Merges every static mesh under `root` into as few draw calls as possible — the "merged static
 * geometry" step of BUILD_PLAN.md §5.1. Each material's colour is baked into vertex colours, so
 * meshes merge by *surface type* (roughness, metalness, emissive, texture, shading, shadow flags)
 * rather than by colour: a street of ~600 meshes and ~70 colours becomes about a dozen draws.
 * Instanced meshes are kept as they are. `root` is consumed (its geometries are disposed).
 *
 * `coarse` (map tiles, B22) snaps roughness and metalness to a few steps first, so the handful of
 * small shiny parts (car paint, chrome, lamp glass) share batches instead of each costing a draw
 * (and a shadow draw) per tile.
 *
 * Roofs of enterable buildings (B30: a group with `userData.cutaway = { hw, hd }`) are batched on
 * their own, one mesh per building, named `cutaway|x|z|hw|hd|rot` with the footprint in world space,
 * so the renderer can hide one roof while Rook is under it.
 */
export function bakeStatic(root: THREE.Object3D, o: { coarse?: boolean } = {}): THREE.Group {
  root.updateMatrixWorld(true);
  const buckets = new Map<
    string,
    { material: THREE.MeshStandardMaterial; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[]; name: string }
  >();
  const keep: THREE.Object3D[] = [];
  const coarse = o.coarse ?? false;
  root.traverse((m) => {
    if (m instanceof THREE.InstancedMesh) {
      keep.push(m);
      return;
    }
    if (!(m instanceof THREE.Mesh)) return;
    const material = m.material as THREE.Material | THREE.Material[];
    if (Array.isArray(material) || !(material instanceof THREE.MeshStandardMaterial) || material.transparent) {
      keep.push(m);
      return;
    }
    const surface = coarse ? snapped(material) : material;
    const roof = cutawayOf(m);
    const key = surfaceKey(surface, m.castShadow, m.receiveShadow) + (roof ? `#${roof}` : '');
    let b = buckets.get(key);
    if (!b) {
      const merged = surface.clone();
      merged.color.set(1, 1, 1);
      merged.vertexColors = true;
      buckets.set(key, (b = { material: merged, cast: m.castShadow, receive: m.receiveShadow, geos: [], name: roof }));
    }
    b.geos.push(normalise((m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrixWorld), material));
  });

  const out = new THREE.Group();
  out.name = 'static-batch';
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, b.material);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.matrixAutoUpdate = false;
    if (b.name) m.name = b.name;
    out.add(m);
  }
  const kept = new Set(keep);
  for (const k of keep) {
    const world = k.matrixWorld.clone();
    k.removeFromParent();
    world.decompose(k.position, k.quaternion, k.scale);
    out.add(k);
  }
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !kept.has(o)) o.geometry.dispose();
  });
  return out;
}

const at = new THREE.Vector3();
/** The cut-away name of the roof `m` belongs to (`cutaway|x|z|hw|hd|rot`, world space), or "". */
function cutawayOf(m: THREE.Object3D): string {
  for (let o: THREE.Object3D | null = m; o; o = o.parent) {
    const c = o.userData.cutaway as { hw: number; hd: number } | undefined;
    if (!c) continue;
    const e = o.matrixWorld.elements;
    at.setFromMatrixPosition(o.matrixWorld);
    const rot = Math.atan2(e[8] ?? 0, e[10] ?? 1);
    return ['cutaway', at.x, at.z, c.hw, c.hd, rot].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join('|');
  }
  return '';
}

const snap = (v: number, steps: readonly number[]): number => steps.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
const ROUGH = [0.3, 0.6, 0.9] as const;
const METAL = [0, 0.35] as const;
/** A copy of the material with roughness and metalness on coarse steps (the grain and the rest kept). */
function snapped(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const r = snap(m.roughness, ROUGH),
    mt = snap(m.metalness, METAL);
  if (r === m.roughness && mt === m.metalness) return m;
  const c = m.clone();
  c.roughness = r;
  c.metalness = mt;
  return c;
}

function surfaceKey(m: THREE.MeshStandardMaterial, cast: boolean, receive: boolean): string {
  return [
    m.roughness,
    m.metalness,
    m.emissive.getHexString(),
    m.emissiveIntensity,
    m.side,
    m.flatShading ? 1 : 0,
    m.map?.uuid ?? '',
    m.vertexColors ? 1 : 0,
    cast ? 1 : 0,
    receive ? 1 : 0,
  ].join('|');
}

/** Non-indexed position/normal/uv/color, so any two geometries can merge. */
function normalise(geo: THREE.BufferGeometry, material: THREE.MeshStandardMaterial): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const count = g.getAttribute('position').count;
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  const colors = new Float32Array(count * 3);
  const c = material.color;
  const existing = material.vertexColors ? (g.attributes.color as THREE.BufferAttribute | undefined) : undefined;
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r * (existing ? existing.getX(i) : 1);
    colors[i * 3 + 1] = c.g * (existing ? existing.getY(i) : 1);
    colors[i * 3 + 2] = c.b * (existing ? existing.getZ(i) : 1);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.clearGroups();
  return g;
}

/** Counts triangles under an object (for budgets and tests). */
export function countTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const n = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    tris += o instanceof THREE.InstancedMesh ? n * o.count : n;
  });
  return Math.round(tris);
}
