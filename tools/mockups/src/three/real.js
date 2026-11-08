// Last Light — "realistic" pass for mockups (MOCKUP TOOLING ONLY, not game code).
// Upgrades a kit scene: CC0 PBR textures (Poly Haven) with world-scale box UVs, HDRI image-based
// lighting, alpha-card foliage and grass, smooth shading, glossy paint/glass, and a camera-like post chain.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const TEXDIR = '../tex/';
const TL = new THREE.TextureLoader();
async function img(url) { return await TL.loadAsync(url); }

// grayscale "detail" version of an albedo: keeps the palette tint, adds real surface variation
function detailFrom(tex, mean = 0.82) {
  const im = tex.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data; let sum = 0;
  for (let i = 0; i < a.length; i += 4) { const l = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; a[i] = l; sum += l; }
  const m = sum / (a.length / 4) / 255, k = mean / m;
  for (let i = 0; i < a.length; i += 4) { const v = Math.min(255, a[i] * k); a[i] = a[i + 1] = a[i + 2] = v; }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
async function set(id, o = {}) {
  const [diff, nor, rough] = await Promise.all(['diff', 'nor', 'rough'].map(k => img(`${TEXDIR}${id}_${k}.jpg`).catch(() => null)));
  const map = o.detail ? detailFrom(diff, o.mean) : diff; map.colorSpace = THREE.SRGBColorSpace;
  if (nor) nor.colorSpace = THREE.NoColorSpace; if (rough) rough.colorSpace = THREE.NoColorSpace;
  [map, nor, rough].forEach(t => { if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } });
  return { map, normalMap: nor, roughnessMap: rough };
}

// World-scale box-projection UVs so textures keep a real-world size on any mesh.
function boxUV(mesh, tile) {
  const g = mesh.geometry; if (!g || !g.attributes.position || g.userData.boxuv === tile) return;
  mesh.updateWorldMatrix(true, false); const s = new THREE.Vector3(); mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * s.x, y = p.getY(i) * s.y, z = p.getZ(i) * s.z, ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.userData.boxuv = tile;
}

// Procedural alpha cards: pine needles, broadleaf clusters, grass blades
function cardTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const R = Math.random;
  if (kind === 'needles') { for (let b = 0; b < 7; b++) { const y0 = 30 + b * 30; g.strokeStyle = '#3b2a1d'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, y0); g.lineTo(128 + (R() - .5) * 20, y0 + 30); g.stroke();
      for (let i = 0; i < 90; i++) { const t = R(), x = 128 + (R() - .5) * (40 + b * 26) * (0.4 + t), y = y0 + t * 34; const sh = 60 + R() * 50; g.strokeStyle = `rgb(${sh * 0.55},${sh + 30},${sh * 0.45})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(128 + (x - 128) * 0.2, y - 6); g.lineTo(x, y + 6); g.stroke(); } } }
  if (kind === 'leaves') { for (let i = 0; i < 520; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 110, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.9; const sh = 70 + R() * 70; g.fillStyle = `rgb(${sh * 0.6 + R() * 25},${sh + 40},${sh * 0.35})`; g.beginPath(); g.ellipse(x, y, 5 + R() * 4, 2.5 + R() * 2, R() * 3, 0, 7); g.fill(); } }
  if (kind === 'grass') { for (let i = 0; i < 140; i++) { const x = 10 + R() * 236, h = 120 + R() * 130, bend = (R() - .5) * 50, sh = 80 + R() * 90; const gr = g.createLinearGradient(0, 256, 0, 256 - h); gr.addColorStop(0, `rgb(${sh * 0.55 + 20},${sh * 0.8 + 20},${sh * 0.35})`); gr.addColorStop(1, `rgb(${sh * 0.85 + 50},${sh + 60},${sh * 0.5 + 10})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - 2.5, 256); g.quadraticCurveTo(x + bend * 0.5, 256 - h * 0.6, x + bend, 256 - h); g.quadraticCurveTo(x + bend * 0.5 + 1, 256 - h * 0.6, x + 2.5, 256); g.fill(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function cardCluster(geoR, h, tex, n, droop = 0.4) {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  for (let i = 0; i < n; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(geoR * 2.1, h), mat); const a = (i / n) * Math.PI * 2;
    p.rotation.set((Math.random() - 0.5) * droop, a, (Math.random() - 0.5) * 0.4); p.position.set(Math.cos(a) * geoR * 0.12, (Math.random() - 0.5) * h * 0.15, Math.sin(a) * geoR * 0.12); p.castShadow = true; p.receiveShadow = true; g.add(p); }
  return g;
}

const near = (c, list, tol = 0.075) => list.some(h => { const o = new THREE.Color(h); return Math.abs(o.r - c.r) + Math.abs(o.g - c.g) + Math.abs(o.b - c.b) < tol * 3; });
const CAT = {
  glass: ['#2C3A44'],
  paint: ['#8A4B3A', '#6F7F70', '#7C8B95', '#5E7A8A'],
  asphalt: ['#55585B', '#63666A', '#4D5053'],
  concrete: ['#C9C3B6', '#B6AFA1', '#97907F', '#BDB3A2', '#9E9A90'],
  wood: ['#A87A52', '#93673F', '#6E4C2E', '#8C8273', '#9A8E7C', '#8A7F6E', '#C48A55'],
  siding: ['#B9B4A6', '#B9AE97', '#8E9C9E', '#A4826A', '#C8BFAE', '#9FB3C2', '#D8CDB8', '#A99A7E'],
  roof: ['#5E7A52', '#4B6343', '#7A5A44', '#6B6A66', '#6F8F5E', '#5A7A4C'],
  bark: ['#5C4632', '#5A4D40', '#6B5A47'],
  metal: ['#3E4245', '#7E8286', '#8B9196', '#6E767C', '#34383A', '#2F3336', '#9AA0A6'],
  rust: ['#8A4E2E', '#8C3A2E'],
};

export async function realify(scene, renderer, o = {}) {
  const S = {};
  [S.grass, S.asphalt, S.walk, S.wall, S.wood, S.siding, S.roof, S.bark, S.mud, S.rust] = await Promise.all([
    set('grass_ground'), set('asphalt_02'), set('brushed_concrete'), set('chipped_concrete', { detail: true, mean: 0.9 }), set('brown_planks_05', { detail: true, mean: 0.95 }),
    set('weathered_plank_siding', { detail: true, mean: 0.95 }), set('grey_roof_tiles', { detail: true, mean: 0.95 }), set('bark_brown_02'), set('brown_mud_leaves_01'), set('rusty_metal')]);
  // HDRI image-based lighting (real sky)
  const hdr = await new HDRLoader().loadAsync(`${TEXDIR}kloofendal_48d_partly_cloudy_puresky_1k.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = o.env ?? 0.55; pm.dispose();
  const needles = cardTex('needles'), leaves = cardTex('leaves'), blades = cardTex('grass');
  const cache = new Map(), meshes = [];
  scene.traverse(m => { if (m.isMesh || m.isInstancedMesh) meshes.push(m); });
  for (const m of meshes) {
    const mat = m.material; if (!mat || Array.isArray(mat) || !mat.isMeshStandardMaterial) continue;
    // grass tufts -> blade cards
    if (m.isInstancedMesh && m.geometry.attributes.position.count > 20 && m.instanceColor && !mat.map) {
      const a = new THREE.PlaneGeometry(0.42, 0.3).translate(0, 0.15, 0), b = a.clone().rotateY(Math.PI / 2);
      const merged = new THREE.BufferGeometry(); const pos = [...a.attributes.position.array, ...b.attributes.position.array], uv = [...a.attributes.uv.array, ...b.attributes.uv.array], nor = [];
      for (let i = 0; i < pos.length / 3; i++) nor.push(0, 1, 0);
      merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      merged.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5]);
      m.geometry = merged; m.castShadow = false; { const ic = m.instanceColor, cc = new THREE.Color(); for (let i = 0; i < m.count; i++) { cc.fromArray(ic.array, i * 3).lerp(new THREE.Color('#ffffff'), 0.55); cc.toArray(ic.array, i * 3); } ic.needsUpdate = true; } m.material = new THREE.MeshStandardMaterial({ map: blades, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, color: '#ffffff', emissive: '#2a3a14', emissiveIntensity: 0.35 }); continue;
    }
    if (m.isInstancedMesh) continue;
    // terrain
    if (mat.vertexColors && m.geometry.attributes.color && !m.parent?.userData?.char) {
      const size = o.terrainSize || 160, t = { ...S.grass };
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (t[k]) { t[k] = t[k].clone(); t[k].repeat.set(size / 4, size / 4); t[k].needsUpdate = true; }
      m.material = new THREE.MeshStandardMaterial({ ...t, vertexColors: true, color: '#ffffff', roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) });
      const col = m.geometry.attributes.color; for (let i = 0; i < col.count; i++) { const c = new THREE.Color(col.getX(i), col.getY(i), col.getZ(i)); c.lerp(new THREE.Color('#ffffff'), 0.25).multiply(new THREE.Color('#d8ffc0')); col.setXYZ(i, c.r, c.g, c.b); } col.needsUpdate = true; continue;
    }
    const c = mat.color; let inChar = false; for (let p = m.parent; p; p = p.parent) if (p.userData.char) { inChar = true; break; }
    if (inChar) { const k = 'char' + mat.uuid; if (!cache.has(k)) { const n = mat.clone(); n.flatShading = false; n.roughness = 0.75; n.normalMap = S.walk.normalMap; n.normalScale = new THREE.Vector2(0.25, 0.25); n.needsUpdate = true; cache.set(k, n); } m.material = cache.get(k); boxUV(m, 0.6); continue; }
    // foliage -> alpha cards
    if (m.geometry.type === 'ConeGeometry' && near(c, ['#4F6E3C', '#58783F', '#466536', '#3E5A31', '#E8EEF2', '#7BA857', '#6E9A4A', '#5A8441', '#4E7838'])) {
      const pr = m.geometry.parameters, cl = cardCluster(pr.radius, pr.height * 1.15, needles, 9, 0.9); cl.position.copy(m.position); cl.rotation.copy(m.rotation); cl.traverse(q => { if (q.material) q.material = q.material.clone(), q.material.color = c.clone().lerp(new THREE.Color('#ffffff'), 0.6); });
      m.parent.add(cl); m.visible = false; continue; }
    if (m.geometry.type === 'IcosahedronGeometry' && near(c, ['#6F8E45', '#7C9A4C', '#5F7F3C', '#8FA552', '#C8742E', '#B5562A', '#D49A3A', '#9E4A28'])) {
      const r = m.geometry.parameters.radius * 1.15, cl = cardCluster(r, r * 2, leaves, 10, 1.4); cl.position.copy(m.position); cl.traverse(q => { if (q.material) q.material = q.material.clone(), q.material.color = c.clone().lerp(new THREE.Color('#ffffff'), 0.6); }); m.parent.add(cl); m.visible = false; continue; }
    let cat = null; for (const [k, list] of Object.entries(CAT)) if (near(c, list, k === 'glass' ? 0.01 : 0.075)) { cat = k; break; }
    if (!cat) { const k = 'sm' + mat.uuid; if (!cache.has(k)) { const n = mat.clone(); n.flatShading = false; n.needsUpdate = true; cache.set(k, n); } m.material = cache.get(k); continue; }
    const key = cat + mat.uuid; if (!cache.has(key)) {
      let n;
      if (cat === 'asphalt') n = new THREE.MeshStandardMaterial({ ...S.asphalt, color: c.clone().lerp(new THREE.Color('#ffffff'), 0.65), roughness: 1 });
      else if (cat === 'concrete') n = new THREE.MeshStandardMaterial({ ...(c.r > 0.7 ? S.wall : S.walk), color: c.r > 0.7 ? c.clone() : c.clone().lerp(new THREE.Color('#ffffff'), 0.4), roughness: 1 });
      else if (cat === 'wood') n = new THREE.MeshStandardMaterial({ ...S.wood, color: c.clone(), roughness: 1 });
      else if (cat === 'siding') n = new THREE.MeshStandardMaterial({ ...S.siding, color: c.clone().lerp(new THREE.Color('#ffffff'), 0.15), roughness: 1 });
      else if (cat === 'roof') n = new THREE.MeshStandardMaterial({ ...S.roof, color: c.clone(), roughness: 1 });
      else if (cat === 'bark') n = new THREE.MeshStandardMaterial({ ...S.bark, color: '#ffffff', roughness: 1 });
      else if (cat === 'rust') n = new THREE.MeshStandardMaterial({ ...S.rust, color: c.clone().lerp(new THREE.Color('#ffffff'), 0.4), metalness: 0.5 });
      else if (cat === 'metal') n = new THREE.MeshStandardMaterial({ color: c.clone(), roughness: 0.45, metalness: 0.7, normalMap: S.rust.normalMap, normalScale: new THREE.Vector2(0.3, 0.3) });
      else if (cat === 'paint') n = new THREE.MeshPhysicalMaterial({ color: c.clone(), roughness: 0.38, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.25 });
      else if (cat === 'glass') n = new THREE.MeshPhysicalMaterial({ color: '#1C262C', roughness: 0.04, metalness: 0.2, envMapIntensity: 1.6 });
      n.emissive = mat.emissive.clone(); n.emissiveIntensity = mat.emissiveIntensity; cache.set(key, n);
    }
    m.material = cache.get(key);
    const tile = { asphalt: 4, concrete: 2.5, wood: 1.6, siding: 2.2, roof: 2, bark: 1.5, rust: 1.5, metal: 2, paint: 2, glass: 2 }[cat];
    if (m.geometry.attributes.uv || cat !== 'glass') boxUV(m, tile);
  }
}

// camera-like finishing: GTAO, gentle bloom, grade (contrast, warm/cool split), vignette, grain, SMAA
const Grade = {
  uniforms: { tDiffuse: { value: null }, time: { value: 1.7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, 1.06);                                   // saturation
      c = (c - 0.5) * 1.07 + 0.5;                                  // contrast
      c += vec3(0.025, 0.01, -0.02) * smoothstep(0.4, 1.0, l);     // warm highlights
      c += vec3(-0.015, 0.0, 0.025) * (1.0 - smoothstep(0.0, 0.4, l)); // cool shadows
      float d = distance(vUv, vec2(0.5)); c *= mix(1.0, 0.72, smoothstep(0.45, 0.9, d)); // vignette
      c += (h(vUv * 1000.0 + time) - 0.5) * 0.028;                 // film grain
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
};
export function realPost(renderer, scene, cam, w, h) {
  const comp = new EffectComposer(renderer); comp.setSize(w, h);
  comp.addPass(new RenderPass(scene, cam));
  const ao = new GTAOPass(scene, cam, w, h); ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1, scale: 1.2 }); ao.blendIntensity = 1.0; comp.addPass(ao);
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.6, 0.88));
  comp.addPass(new OutputPass()); comp.addPass(new ShaderPass(Grade)); comp.addPass(new SMAAPass(w, h));
  comp.render(); comp.render();
}
