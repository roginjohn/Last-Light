import * as THREE from 'three';
import { addRim } from './rim';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Draws a jointed model (Rook, Scout) in one draw call per kind of surface instead of one per part.
 * The joint hierarchy stays as it is, so the animation code keeps posing it; the part meshes stop
 * drawing, and one merged mesh takes their place whose vertices are moved in the shader by their
 * part's transform (rigid-part skinning, like the crowd's, from a small float texture written each
 * frame). Rook went from 34 draws a frame with shadows to 4.
 *
 * Parts keep their colour as vertex colours. Parts whose materials differ in more than colour
 * (flat or smooth shading, roughness, metalness, glow) get a merged mesh each. Hiding a part or
 * one of its joints (`visible = false`) hides it here too. Meshes added to the model later, sprites
 * and transparent or textured parts are left alone and draw as before.
 */
export function skinRig(root: THREE.Object3D): SkinnedRig {
  const nodes: Node[] = [];
  const index = (o: THREE.Object3D, parent: number): void => {
    const i = nodes.push({ o, parent, rel: new THREE.Matrix4(), shown: true }) - 1;
    for (const c of o.children) index(c, i);
  };
  for (const c of root.children) index(c, -1);

  const groups = new Map<
    string,
    { material: THREE.MeshStandardMaterial; geometries: THREE.BufferGeometry[]; shadow: boolean; receive: boolean }
  >();
  const parts: number[] = [];
  nodes.forEach((n, i) => {
    const m = n.o;
    if (!(m instanceof THREE.Mesh) || !mergeable(m.material)) return;
    const part = parts.push(i) - 1;
    const key = signature(m.material);
    const g = groups.get(key) ?? { material: m.material, geometries: [], shadow: false, receive: false };
    g.geometries.push(partGeometry(m.geometry as THREE.BufferGeometry, part, m.material.color));
    g.shadow ||= m.castShadow;
    g.receive ||= m.receiveShadow;
    groups.set(key, g);
    m.layers.disableAll(); // still in the hierarchy (it carries the part's transform), never drawn
  });

  const data = new Float32Array(Math.max(1, parts.length) * 12);
  const texture = new THREE.DataTexture(data, Math.max(1, parts.length) * 3, 1, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  const uniforms = { uRigParts: { value: texture } };

  /** Writes every part's transform, relative to the model's root, into the texture. */
  const update = (): void => {
    for (const n of nodes) {
      if (n.o.matrixAutoUpdate) n.o.updateMatrix();
      const p = n.parent >= 0 ? nodes[n.parent] : undefined;
      if (p) n.rel.multiplyMatrices(p.rel, n.o.matrix);
      else n.rel.copy(n.o.matrix);
      n.shown = n.o.visible && (p ? p.shown : true);
    }
    parts.forEach((ni, part) => {
      const n = nodes[ni];
      if (!n) return;
      const e = n.rel.elements,
        o = part * 12;
      if (!n.shown) return void data.fill(0, o, o + 12); // a zero matrix: every vertex at one point, nothing drawn
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[o + r * 4 + c] = e[c * 4 + r] ?? 0;
    });
    texture.needsUpdate = true;
  };

  const meshes: THREE.Mesh[] = [];
  const materials: THREE.Material[] = [];
  for (const g of groups.values()) {
    const geometry = mergeGeometries(g.geometries, false);
    for (const x of g.geometries) x.dispose();
    if (!geometry) continue;
    // The parts move in the shader, so culling can't use the vertices: a sphere around the whole model.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3);
    const material = g.material.clone();
    material.color.set('#ffffff');
    material.vertexColors = true;
    material.onBeforeCompile = (s) => patch(s, uniforms, true);
    material.customProgramCacheKey = () => 'rig';
    addRim(material); // B66: the clone dropped the kit material's patch
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => patch(s, uniforms, false);
    depth.customProgramCacheKey = () => 'rig-depth';
    const mesh = new THREE.Mesh(geometry, material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = g.shadow;
    mesh.receiveShadow = g.receive;
    // Poses are applied before the frame renders; the shadow pass comes first when there is one.
    mesh.onBeforeShadow = update;
    mesh.onBeforeRender = update;
    root.add(mesh);
    meshes.push(mesh);
    materials.push(material, depth);
  }
  update();

  return {
    meshes,
    parts: parts.length,
    update,
    dispose() {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      for (const m of materials) m.dispose();
      texture.dispose();
    },
  };
}

export interface SkinnedRig {
  /** The merged meshes that draw the model now (one per kind of surface). */
  readonly meshes: readonly THREE.Mesh[];
  /** How many part meshes they replace. */
  readonly parts: number;
  /** Writes the parts' current transforms. Runs by itself before each draw. */
  update(): void;
  dispose(): void;
}

interface Node {
  o: THREE.Object3D;
  parent: number;
  /** Transform relative to the model's root. */
  rel: THREE.Matrix4;
  shown: boolean;
}

function mergeable(m: THREE.Material | THREE.Material[]): m is THREE.MeshStandardMaterial {
  return m instanceof THREE.MeshStandardMaterial && !m.transparent && !m.map;
}

/** Everything about a material except its colour: parts with the same signature share a mesh. */
function signature(m: THREE.MeshStandardMaterial): string {
  return [m.flatShading, m.roughness, m.metalness, m.emissive.getHex(), m.emissiveIntensity, m.side].join('|');
}

/** A part's geometry with its part number and colour on every vertex. */
function partGeometry(source: THREE.BufferGeometry, part: number, color: THREE.Color): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g.clearGroups();
  const n = g.getAttribute('position').count;
  const parts = new Float32Array(n).fill(part);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  g.setAttribute('aPart', new THREE.BufferAttribute(parts, 1));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const HEADER = /* glsl */ `
attribute float aPart;
uniform sampler2D uRigParts;
mat4 rigM;
mat4 rigPart() {
  int c = int(aPart + 0.5) * 3;
  vec4 r0 = texelFetch(uRigParts, ivec2(c, 0), 0);
  vec4 r1 = texelFetch(uRigParts, ivec2(c + 1, 0), 0);
  vec4 r2 = texelFetch(uRigParts, ivec2(c + 2, 0), 0);
  return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0)));
}
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: Record<string, THREE.IUniform>, withNormals: boolean): void {
  Object.assign(shader.uniforms, uniforms);
  let v = shader.vertexShader.replace('#include <common>', `#include <common>\n${HEADER}`);
  if (withNormals) {
    v = v
      .replace('#include <beginnormal_vertex>', 'rigM = rigPart();\nvec3 objectNormal = mat3(rigM) * normal;')
      .replace('#include <begin_vertex>', 'vec3 transformed = (rigM * vec4(position, 1.0)).xyz;');
  } else {
    v = v.replace('#include <begin_vertex>', 'rigM = rigPart();\nvec3 transformed = (rigM * vec4(position, 1.0)).xyz;');
  }
  shader.vertexShader = v;
}
