// Last Light — Three.js mockup kit (r186). MOCKUP TOOLING ONLY, not game code.
// Builds procedural low-poly "stylized realism" props so the visual target can be judged
// in the real renderer: flat-shaded PBR (MeshStandardMaterial), one shadowed key light,
// hemisphere fill, fog, ACES tone mapping. Patterns follow the threejs-* agent skills.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- palette (handoff palette, grounded: slightly desaturated, earthier) ----------
export const P = {
  grass: ['#7E9B57', '#87A35E', '#738F4E', '#91AA66', '#6C8749'], dirt: '#8A6A47', dirtD: '#6E5238', mud: '#5E4B36',
  pine: ['#4F6E3C', '#58783F', '#466536', '#3E5A31'], leaf: ['#6F8E45', '#7C9A4C', '#5F7F3C', '#8FA552'],
  bark: '#5C4632', wood: '#A87A52', wood2: '#93673F', woodD: '#6E4C2E', woodGrey: '#8C8273',
  roof: '#5E7A52', roofD: '#4B6343', roofRust: '#7A5A44', roofGrey: '#6B6A66',
  concrete: '#C9C3B6', concrete2: '#B6AFA1', concreteD: '#97907F', asphalt: '#55585B', asphaltL: '#63666A', line: '#D8D1BC',
  sidingA: '#B9AE97', sidingB: '#8E9C9E', sidingC: '#A4826A', sidingD: '#C8BFAE', trim: '#E4DED0',
  glass: '#2C3A44', lamp: '#FFD27A', orange: '#E8761C', orangeD: '#C9621A', yellowGen: '#E2B33C',
  water: '#4F7F99', waterL: '#6A9AB3', sand: '#CDB98C', snow: '#EEF1F3', ice: '#B9D2DF', desert: '#D4B98A', desertD: '#BE9A68',
  cap: '#5E7F48', jacket: '#6F7B4A', jacketD: '#5A6440', pants: '#4A5566', boots: '#3A332D', skin: '#E0B48E', pack: '#7A5636',
  zskin: '#9DAD86', zskinD: '#7E8F6C', rust: '#8A4E2E', metal: '#8B9196', dark: '#2A2D2E',
};

// ---------- seeded randomness (procedural-gen skill: own your RNG) ----------
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
let R = rng(7);
export const reseed = s => (R = rng(s));
const rr = (a, b) => a + R() * (b - a);
const pick = a => a[Math.floor(R() * a.length)];

// value noise / fbm for terrain
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2; a *= 0.5; } return s; }

// ---------- materials ----------
const MC = new Map();
export function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!MC.has(k)) MC.set(k, new THREE.MeshStandardMaterial({ color, flatShading: o.flat ?? true, roughness: o.r ?? 0.9, metalness: o.m ?? 0, emissive: o.e || '#000000', emissiveIntensity: o.ei ?? 1, transparent: !!o.t, opacity: o.op ?? 1, depthWrite: o.dw ?? !o.t, side: o.ds ? THREE.DoubleSide : THREE.FrontSide, vertexColors: !!o.vc }));
  return MC.get(k);
}
export function mesh(geo, color, o = {}) {
  const m = new THREE.Mesh(geo, typeof color === 'string' ? mat(color, o) : color);
  m.castShadow = o.cast ?? true; m.receiveShadow = o.recv ?? true; return m;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const RB = (w, h, d, r = 0.04, s = 1) => new RoundedBoxGeometry(w, h, d, s, r);
function at(o, x, y, z, ry = 0, rx = 0, rz = 0) { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; }
function jitter(geo, amt) { const p = geo.attributes.position; const seen = new Map();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, [rr(-amt, amt), rr(-amt, amt), rr(-amt, amt)]); const j = seen.get(k); p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]); }
  geo.computeVertexNormals(); return geo; }

// ---------- renderer / camera / lights ----------
export function makeRenderer(canvas, w, h, tier = 'high', alpha = false) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier !== 'low', preserveDrawingBuffer: true, alpha });
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = tier !== 'low'; renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}
// "Isometric-feel" perspective camera: fixed 45° yaw, ~50° pitch, narrow FOV.
export function isoCamera(w, h, target, dist = 40, fov = 26, pitch = 50, yaw = 45) {
  const cam = new THREE.PerspectiveCamera(fov, w / h, 0.5, 400);
  const p = THREE.MathUtils.degToRad(pitch), y = THREE.MathUtils.degToRad(yaw);
  cam.position.set(target.x + dist * Math.cos(p) * Math.sin(y), target.y + dist * Math.sin(p), target.z + dist * Math.cos(p) * Math.cos(y));
  cam.lookAt(target); return cam;
}
export function lighting(scene, preset = 'day', o = {}) {
  const L = {
    day: { sky: '#D7E6F0', gnd: '#6B5B42', hemi: 1.15, sun: '#FFF1DC', si: 3.0, dir: [0.55, 1, 0.3], fog: '#CFD8D2', fn: 70, ff: 170, bg: '#CFD8D2' },
    golden: { sky: '#F2DCC0', gnd: '#5E4B38', hemi: 1.0, sun: '#FFD9A6', si: 3.1, dir: [0.75, 0.62, 0.15], fog: '#E9D8BE', fn: 60, ff: 160, bg: '#E9D8BE' },
    dusk: { sky: '#D2B4BE', gnd: '#5A4A40', hemi: 1.05, sun: '#FFB27A', si: 2.9, dir: [0.9, 0.38, -0.1], fog: '#C8A699', fn: 50, ff: 150, bg: '#B98F8A' },
    night: { sky: '#3A4C78', gnd: '#141820', hemi: 0.42, sun: '#9DB6E8', si: 0.55, dir: [-0.4, 1, 0.5], fog: '#1C2440', fn: 30, ff: 95, bg: '#1C2440' },
    overcast: { sky: '#A9B4BB', gnd: '#3F4A44', hemi: 1.15, sun: '#C9D2D8', si: 1.1, dir: [0.4, 1, 0.3], fog: '#8E989C', fn: 22, ff: 80, bg: '#8E989C' },
    snow: { sky: '#E3ECF4', gnd: '#9AA3AA', hemi: 1.25, sun: '#FFF6EA', si: 2.6, dir: [0.55, 0.9, 0.35], fog: '#DCE4EA', fn: 50, ff: 150, bg: '#DCE4EA' },
  }[preset];
  scene.background = new THREE.Color(o.bg || L.bg);
  if (o.fog !== false) scene.fog = new THREE.Fog(L.fog, o.fn || L.fn, o.ff || L.ff);
  scene.add(new THREE.HemisphereLight(L.sky, L.gnd, o.hemi ?? L.hemi));
  const sun = new THREE.DirectionalLight(L.sun, o.si ?? L.si);
  const t = o.target || new THREE.Vector3();
  sun.position.set(t.x + L.dir[0] * 40, t.y + L.dir[1] * 40, t.z + L.dir[2] * 40); sun.target.position.copy(t);
  sun.castShadow = true; const s = o.shadow || 30;
  sun.shadow.mapSize.set(o.smap || 2048, o.smap || 2048);
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target); return sun;
}

// ---------- terrain ----------
// flat play area with gentle undulation; heights rise at the edges; per-face vertex colours.
export function terrain(scene, o = {}) {
  const size = o.size || 120, seg = o.seg || 110, cx = o.cx || 0, cz = o.cz || 0;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  const hf = o.height || ((x, z) => (fbm(x * 0.05, z * 0.05) - 0.5) * 0.6);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz; p.setY(i, hf(x, z)); p.setX(i, x); p.setZ(i, z); }
  const g = geo.toNonIndexed(); const gp = g.attributes.position; const cols = new Float32Array(gp.count * 3); const c = new THREE.Color();
  const ca = new THREE.Color(), cb = new THREE.Color();
  const cf = o.color || ((x, z, y) => { const n = fbm(x * 0.07 + 3, z * 0.07), d = fbm(x * 0.11 + 9, z * 0.11);
    ca.set('#7A9553').lerp(cb.set('#93AA63'), Math.min(1, Math.max(0, (n - 0.3) * 2)));
    if (d > 0.66) ca.lerp(cb.set('#8D7552'), Math.min(1, (d - 0.66) * 6)); return ca.getStyle(); });
  for (let i = 0; i < gp.count; i += 3) {
    const x = (gp.getX(i) + gp.getX(i + 1) + gp.getX(i + 2)) / 3, z = (gp.getZ(i) + gp.getZ(i + 1) + gp.getZ(i + 2)) / 3, y = (gp.getY(i) + gp.getY(i + 1) + gp.getY(i + 2)) / 3;
    c.set(cf(x, z, y)); c.offsetHSL(0, 0, rr(-0.012, 0.012));
    for (let k = 0; k < 3; k++) { cols[(i + k) * 3] = c.r; cols[(i + k) * 3 + 1] = c.g; cols[(i + k) * 3 + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  m.receiveShadow = true; scene.add(m); return hf;
}
// a flat strip (road, path, slab) laid on the ground
export function slab(scene, x, z, w, d, color, y = 0.02, ry = 0, o = {}) { const m = mesh(B(w, 0.06, d), color, { cast: false, ...o }); at(m, x, y, z, ry); scene.add(m); return m; }
export function road(scene, x, z, len, wid, axis = 'x', o = {}) {
  const w = axis === 'x' ? len : wid, d = axis === 'x' ? wid : len;
  slab(scene, x, z, w, d, P.asphalt, 0.03);
  // patches & cracks
  for (let i = 0; i < len / 4; i++) { const a = rr(-len / 2, len / 2), b = rr(-wid / 2.6, wid / 2.6); slab(scene, axis === 'x' ? x + a : x + b, axis === 'x' ? z + b : z + a, rr(0.8, 2.4), rr(0.6, 1.6), pick([P.asphaltL, '#4D5053']), 0.04, rr(0, 3)); }
  if (o.lines !== false) for (let k = -len / 2 + 1; k < len / 2; k += 3) slab(scene, axis === 'x' ? x + k : x, axis === 'x' ? z : z + k, axis === 'x' ? 1.4 : 0.14, axis === 'x' ? 0.14 : 1.4, P.line, 0.05);
  if (o.curbs !== false) { const cw = 0.9; [-1, 1].forEach(sg => slab(scene, axis === 'x' ? x : x + sg * (wid / 2 + cw / 2), axis === 'x' ? z + sg * (wid / 2 + cw / 2) : z, axis === 'x' ? len : cw, axis === 'x' ? cw : len, P.concrete2, 0.08)); }
}

// ---------- vegetation ----------
export function grass(scene, area, count, o = {}) {
  const blade = new THREE.ConeGeometry(0.05, 0.42, 3, 1); blade.translate(0, 0.21, 0);
  const tuft = mergeGeometries([0, 1, 2, 3].map(i => { const b = blade.clone(); b.rotateZ(rr(-0.35, 0.35)); b.rotateX(rr(-0.35, 0.35)); b.translate(rr(-0.08, 0.08), 0, rr(-0.08, 0.08)); return b; }));
  const im = new THREE.InstancedMesh(tuft, new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1 }), count);
  const d = new THREE.Object3D(), c = new THREE.Color(); let n = 0;
  for (let i = 0; i < count * 4 && n < count; i++) {
    const x = rr(area[0], area[2]), z = rr(area[1], area[3]);
    if (o.avoid && o.avoid(x, z)) continue;
    d.position.set(x, o.h ? o.h(x, z) : 0, z); d.rotation.y = rr(0, 6.28); const s = rr(0.7, 1.4) * (o.s || 1); d.scale.set(s, s * rr(0.8, 1.3), s); d.updateMatrix();
    im.setMatrixAt(n, d.matrix); c.set(o.color ? pick(o.color) : pick(['#7D9A52', '#8BA65A', '#6E8C47', '#99AE62', '#A3A55E'])); im.setColorAt(n, c); n++;
  }
  im.count = n; im.receiveShadow = true; im.castShadow = false; scene.add(im); return im;
}
export function pine(scene, x, z, s = 1, o = {}) {
  const g = new THREE.Group(); const cols = o.cols || P.pine;
  g.add(at(mesh(new THREE.CylinderGeometry(0.1 * s, 0.17 * s, 1.4 * s, 6), P.bark), 0, 0.7 * s, 0));
  const tiers = o.tiers || 3;
  for (let i = 0; i < tiers; i++) {
    const r = (1.25 - i * 0.3) * s, h = (1.9 - i * 0.25) * s;
    const cone = jitter(new THREE.ConeGeometry(r, h, 7, 1), 0.08 * s);
    g.add(at(mesh(cone, o.snow && i === tiers - 1 ? P.snow : cols[(i + Math.floor(rr(0, 2))) % cols.length]), 0, (1.4 + i * 0.95) * s + h * 0.2, 0, rr(0, 3)));
    if (o.snow) g.add(at(mesh(new THREE.ConeGeometry(r * 0.75, h * 0.35, 7, 1), P.snow), 0, (1.4 + i * 0.95) * s + h * 0.55, 0));
  }
  at(g, x, o.y || 0, z, rr(0, 6)); scene.add(g); return g;
}
export function broadleaf(scene, x, z, s = 1, o = {}) {
  const g = new THREE.Group(); const cols = o.cols || P.leaf;
  g.add(at(mesh(new THREE.CylinderGeometry(0.11 * s, 0.2 * s, 2.2 * s, 6), P.bark), 0, 1.1 * s, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.05 * s, 0.08 * s, 1.1 * s, 5), P.bark), 0.35 * s, 2.1 * s, 0, 0, 0, -0.6));
  for (let i = 0; i < 4; i++) { const r = rr(0.8, 1.2) * s; g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(r, 0), 0.12 * s), pick(cols)), rr(-0.7, 0.7) * s, rr(2.6, 3.6) * s, rr(-0.7, 0.7) * s)); }
  at(g, x, 0, z, rr(0, 6)); scene.add(g); return g;
}
export function deadTree(scene, x, z, s = 1, y = 0) {
  const g = new THREE.Group(); const c = '#5A4D40';
  g.add(at(mesh(new THREE.CylinderGeometry(0.07 * s, 0.16 * s, 3 * s, 5), c), 0, 1.5 * s, 0));
  [[0.6, 1.9, 0.7], [-0.5, 2.3, -0.8], [0.2, 2.7, 0.5]].forEach(([dx, y2, rz]) => g.add(at(mesh(new THREE.CylinderGeometry(0.03 * s, 0.06 * s, 1.2 * s, 4), c), dx * s * 0.6, y2 * s, 0, rr(0, 3), 0, rz)));
  at(g, x, y, z, rr(0, 6)); scene.add(g); return g;
}
export function bush(scene, x, z, s = 1, cols = P.leaf) { const g = new THREE.Group(); for (let i = 0; i < 3; i++) g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(rr(0.35, 0.55) * s, 0), 0.06), pick(cols)), rr(-0.35, 0.35) * s, 0.3 * s, rr(-0.35, 0.35) * s)); at(g, x, 0, z); scene.add(g); return g; }
export function rock(scene, x, z, s = 1, col = '#8E8B84', y = 0) { const g = jitter(new THREE.DodecahedronGeometry(0.6 * s, 0), 0.12 * s); g.scale(1, rr(0.5, 0.8), rr(0.8, 1.2)); const m = at(mesh(g, col), x, y + 0.15 * s, z, rr(0, 6)); scene.add(m); return m; }

// ---------- props ----------
export function crate(scene, x, z, y = 0, s = 0.8, ry = 0) {
  const g = new THREE.Group(); g.add(at(mesh(RB(s, s * 0.8, s, 0.03), P.wood), 0, s * 0.4, 0));
  [-1, 1].forEach(k => { g.add(at(mesh(B(s + 0.02, 0.08, 0.08), P.woodD), 0, s * 0.4 + k * s * 0.3, s / 2)); g.add(at(mesh(B(0.08, 0.08, s + 0.02), P.woodD), s / 2, s * 0.4 + k * s * 0.3, 0)); });
  at(g, x, y, z, ry); scene.add(g); return g;
}
export function barrel(scene, x, z, col = P.rust, y = 0, tipped = false) {
  const g = new THREE.Group(); g.add(at(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), col, { r: 0.7, m: 0.3 }), 0, 0.45, 0));
  [0.15, 0.75].forEach(h => g.add(at(mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.05, 10), '#3D3A36', { m: 0.4, r: 0.6 }), 0, h, 0)));
  if (tipped) { g.rotation.z = Math.PI / 2; g.position.y = 0.32; }
  g.position.x = x; g.position.z = z; if (!tipped) g.position.y = y; scene.add(g); return g;
}
export function tire(scene, x, z, y = 0.12) { const m = at(mesh(new THREE.TorusGeometry(0.32, 0.13, 6, 10), '#262626'), x, y, z, 0, Math.PI / 2); scene.add(m); return m; }
export function sandbags(scene, x, z, len = 2, ry = 0) { const g = new THREE.Group(); for (let r = 0; r < 2; r++) for (let i = 0; i < len / 0.55; i++) g.add(at(mesh(RB(0.55, 0.22, 0.35, 0.08, 2), '#A99A74'), -len / 2 + i * 0.55 + (r ? 0.27 : 0), 0.11 + r * 0.22, 0)); at(g, x, 0, z, ry); scene.add(g); return g; }
export function debris(scene, x, z, n = 6, spread = 1.5) { for (let i = 0; i < n; i++) { const m = at(mesh(B(rr(0.6, 1.6), 0.06, rr(0.1, 0.18)), pick([P.wood, P.woodD, P.woodGrey])), x + rr(-spread, spread), 0.05 + rr(0, 0.12), z + rr(-spread, spread), rr(0, 6), 0, rr(-0.2, 0.2)); scene.add(m); } }
export function trash(scene, x, z, n = 3) { for (let i = 0; i < n; i++) scene.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.25, 0), 0.05), '#2E3231', { r: 0.4 }), x + rr(-0.5, 0.5), 0.2, z + rr(-0.5, 0.5))); }
export function lampPost(scene, x, z, o = {}) {
  const g = new THREE.Group(); const h = o.h || 4.2;
  g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.1, h, 6), '#3E4245', { m: 0.5, r: 0.5 }), 0, h / 2, 0));
  g.add(at(mesh(B(1.0, 0.07, 0.07), '#3E4245', { m: 0.5 }), 0.45, h - 0.05, 0));
  g.add(at(mesh(B(0.42, 0.14, 0.26), '#34383A'), 0.9, h - 0.12, 0));
  g.add(at(mesh(B(0.34, 0.03, 0.2), o.on ? P.lamp : '#9A9A90', { e: o.on ? P.lamp : '#000', ei: 2 }), 0.9, h - 0.2, 0));
  at(g, x, 0, z, o.ry || 0); scene.add(g);
  if (o.on) { const l = new THREE.PointLight(P.lamp, o.i || 18, 12, 2); const wp = new THREE.Vector3(0.9, h - 0.5, 0).applyEuler(g.rotation).add(g.position); l.position.copy(wp); scene.add(l); }
  return g;
}
export function powerPole(scene, x, z, ry = 0, h = 7.5) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.11, 0.15, h, 6), '#6B5A47'), 0, h / 2, 0));
  g.add(at(mesh(B(2.0, 0.12, 0.12), '#6B5A47'), 0, h - 0.5, 0));
  [-0.85, 0, 0.85].forEach(dx => g.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 6), '#A9B4AE', { r: 0.4 }), dx, h - 0.35, 0)));
  g.add(at(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8), '#7E8286', { m: 0.4 }), 0, h - 1.4, 0.25));
  at(g, x, 0, z, ry); scene.add(g); return { g, tops: [-0.85, 0, 0.85].map(dx => new THREE.Vector3(dx, h - 0.27, 0).applyEuler(g.rotation).add(g.position)) };
}
export function wire(scene, a, b, sag = 0.7, col = '#1E1F20') {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const m = mesh(new THREE.TubeGeometry(curve, 16, 0.018, 4), col, { cast: true }); scene.add(m); return m;
}
export function wires(scene, p1, p2, sag) { p1.tops.forEach((t, i) => wire(scene, t, p2.tops[i], sag)); }
export function car(scene, x, z, ry = 0, col = '#7C8B95', o = {}) {
  const g = new THREE.Group(); const L = 4.2, W = 1.8;
  const prof = new THREE.Shape(); prof.moveTo(-L / 2, 0.35); prof.lineTo(L / 2, 0.35); prof.lineTo(L / 2, 0.85); prof.lineTo(L / 2 - 0.9, 0.95); prof.lineTo(-L / 2 + 0.3, 0.95); prof.lineTo(-L / 2, 0.8); prof.closePath();
  const body = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }); body.translate(0, 0, -W / 2);
  g.add(mesh(body, col, { r: 0.55, m: 0.25 }));
  const cab = new THREE.Shape(); cab.moveTo(-1.15, 0.95); cab.lineTo(0.85, 0.95); cab.lineTo(0.35, 1.5); cab.lineTo(-0.95, 1.5); cab.closePath();
  const cg = new THREE.ExtrudeGeometry(cab, { depth: W - 0.24, bevelEnabled: false }); cg.translate(0, 0, -(W - 0.24) / 2); g.add(mesh(cg, P.glass, { r: 0.25, m: 0.3 }));
  const rf = new THREE.Shape(); rf.moveTo(-0.97, 1.47); rf.lineTo(0.37, 1.47); rf.lineTo(0.35, 1.56); rf.lineTo(-0.95, 1.56); rf.closePath();
  const rg = new THREE.ExtrudeGeometry(rf, { depth: W - 0.2, bevelEnabled: false }); rg.translate(0, 0, -(W - 0.2) / 2); g.add(mesh(rg, col, { r: 0.55, m: 0.25 }));
  [[-1.3, 1], [1.3, 1], [-1.3, -1], [1.3, -1]].forEach(([dx, dz], i) => { const wgeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10); wgeo.rotateX(Math.PI / 2); g.add(at(mesh(wgeo, '#232323'), dx, o.flat && i === 1 ? 0.28 : 0.36, dz * (W / 2 - 0.05))); });
  g.add(at(mesh(B(0.06, 0.12, 0.35), '#E8E2C8', { e: o.lights ? '#FFE9B0' : '#000' }), L / 2 + 0.02, 0.7, 0.55)); g.add(at(mesh(B(0.06, 0.12, 0.35), '#E8E2C8'), L / 2 + 0.02, 0.7, -0.55));
  g.add(at(mesh(B(0.06, 0.12, 0.3), '#8E2E26'), -L / 2 - 0.02, 0.72, 0.6)); g.add(at(mesh(B(0.06, 0.12, 0.3), '#8E2E26'), -L / 2 - 0.02, 0.72, -0.6));
  if (o.rust !== false) for (let i = 0; i < 4; i++) g.add(at(mesh(B(rr(0.3, 0.7), rr(0.15, 0.3), 0.02), P.rust, { r: 1 }), rr(-1.6, 1.6), rr(0.45, 0.75), W / 2 + 0.055));
  if (o.trunkOpen) { const lid = mesh(B(0.9, 0.05, W - 0.1), col, { r: 0.55, m: 0.25 }); at(lid, -L / 2 + 0.2, 1.3, 0, 0, 0, -1.2); g.add(lid); }
  g.rotation.y = ry; g.position.set(x, 0, z); if (o.tilt) g.rotation.z = o.tilt; scene.add(g); return g;
}

// ---------- buildings ----------
// House with foundation, siding, corner trim, framed windows (lit/boarded/broken), door, porch, gable roof, chimney.
export function house(scene, x, z, o = {}) {
  const w = o.w || 7, d = o.d || 6, h = o.h || 3, ry = o.ry || 0, wall = o.wall || P.sidingA, roof = o.roof || P.roof;
  const g = new THREE.Group();
  g.add(at(mesh(B(w + 0.3, 0.4, d + 0.3), P.concrete2), 0, 0.2, 0));
  g.add(at(mesh(B(w, h, d), wall, { r: 0.95 }), 0, 0.4 + h / 2, 0));
  // siding courses (subtle horizontal boards on the two camera-facing sides)
  for (let y = 0.8; y < h + 0.3; y += 0.45) { g.add(at(mesh(B(w + 0.02, 0.04, 0.02), new THREE.Color(wall).offsetHSL(0, 0, -0.05).getStyle()), 0, y, d / 2 + 0.01)); g.add(at(mesh(B(0.02, 0.04, d + 0.02), new THREE.Color(wall).offsetHSL(0, 0, -0.05).getStyle()), w / 2 + 0.01, y, 0)); }
  [[w / 2, d / 2], [-w / 2, d / 2], [w / 2, -d / 2]].forEach(([a, b]) => g.add(at(mesh(B(0.16, h, 0.16), P.trim), a, 0.4 + h / 2, b)));
  const win = (px, py, face, state) => { // face 'z' = front (+z), 'x' = side (+x)
    const fw = 1.1, fh = 1.25, gx = new THREE.Group();
    gx.add(at(mesh(B(fw + 0.16, fh + 0.16, 0.08), P.trim), 0, 0, 0));
    const lit = state === 'lit', br = state === 'broken';
    gx.add(at(mesh(B(fw, fh, 0.1), lit ? '#F2C266' : P.glass, { r: lit ? 0.6 : 0.15, m: lit ? 0 : 0.3, e: lit ? '#F0B04A' : '#000', ei: lit ? 1.6 : 1 }), 0, 0, 0.01));
    gx.add(at(mesh(B(0.05, fh, 0.12), P.trim), 0, 0, 0.02)); gx.add(at(mesh(B(fw, 0.05, 0.12), P.trim), 0, 0, 0.02));
    gx.add(at(mesh(B(fw + 0.3, 0.07, 0.2), P.trim), 0, -fh / 2 - 0.08, 0.06));
    if (state === 'boarded') [[0.3, 0.35], [-0.2, -0.3], [0.05, 0]].forEach(([yy, rz]) => gx.add(at(mesh(B(fw + 0.35, 0.16, 0.05), pick([P.wood, P.woodGrey, P.wood2])), 0, yy, 0.09, 0, 0, rz)));
    if (br) gx.add(at(mesh(new THREE.ConeGeometry(0.25, 0.5, 3), '#1A2026'), 0.2, 0.25, 0.08, 0, Math.PI / 2, 0.4));
    if (face === 'z') at(gx, px, py, d / 2 + 0.04); else at(gx, w / 2 + 0.04, py, px, Math.PI / 2);
    g.add(gx); if (lit && o.lightsOn) { const l = new THREE.PointLight('#FFC870', 6, 7, 2); l.position.set(face === 'z' ? px : w / 2 + 1, py, face === 'z' ? d / 2 + 1 : px); g.add(l); }
  };
  const ws = o.windows || 'clean';
  const st = i => Array.isArray(ws) ? ws[i % ws.length] : ws;
  const doorX = o.doorX ?? -w * 0.18;
  [-w * 0.36, w * 0.2].forEach((px, i) => win(px, 0.4 + h * 0.55, 'z', st(i)));
  [-d * 0.22, d * 0.22].forEach((px, i) => win(px, 0.4 + h * 0.55, 'x', st(i + 2)));
  g.add(at(mesh(B(1.0, 2.0, 0.1), o.door || P.woodD), doorX, 1.4, d / 2 + 0.05)); g.add(at(mesh(B(1.2, 2.15, 0.06), P.trim), doorX, 1.45, d / 2 + 0.02));
  g.add(at(mesh(B(1.6, 0.2, 0.8), P.concrete2), doorX, 0.1, d / 2 + 0.4));
  if (o.porch) { g.add(at(mesh(B(w * 0.6, 0.18, 1.6), P.wood2), doorX + w * 0.1, 0.42, d / 2 + 0.8)); [-1, 1].forEach(k => g.add(at(mesh(B(0.14, 2.4, 0.14), P.trim), doorX + w * 0.1 + k * w * 0.28, 1.6, d / 2 + 1.5))); g.add(at(mesh(B(w * 0.64, 0.1, 1.9), roof), doorX + w * 0.1, 2.85, d / 2 + 0.85, 0, -0.18)); }
  // gable roof along x
  const rh = o.rh || 1.6, ov = 0.4, half = d / 2 + ov, slope = Math.hypot(half, rh), ang = Math.atan2(rh, half), top = 0.4 + h;
  const slabG = B(w + ov * 2, 0.14, slope);
  if (!o.ruined) g.add(at(mesh(slabG, roof, { r: 0.85 }), 0, top + rh / 2, -half / 2, 0, -ang));
  else g.add(at(mesh(B(w * 0.55 + ov, 0.14, slope), roof), -w * 0.22, top + rh / 2, -half / 2, 0, -ang));
  if (!o.ruined) g.add(at(mesh(slabG, new THREE.Color(roof).offsetHSL(0, 0, 0.06).getStyle(), { r: 0.85 }), 0, top + rh / 2, half / 2, 0, ang));
  else { g.add(at(mesh(B(w * 0.45, 0.14, slope), new THREE.Color(roof).offsetHSL(0, 0, 0.06).getStyle()), -w * 0.27, top + rh / 2, half / 2, 0, ang)); debris(g, w * 0.2, 0, 5, 1.2); }
  const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rh); tri.closePath();
  const gab = new THREE.ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false });
  [w / 2 - 0.1, -w / 2].forEach(px => g.add(at(mesh(gab, wall), px, top, 0, Math.PI / 2)));
  g.add(at(mesh(B(w + ov * 2, 0.12, 0.2), new THREE.Color(roof).offsetHSL(0, 0, -0.08).getStyle()), 0, top + rh + 0.02, 0));
  if (o.chimney !== false) g.add(at(mesh(B(0.6, 1.6, 0.6), '#7E5F4E'), w * 0.28, top + rh * 0.7, -d * 0.15));
  at(g, x, 0, z, ry); scene.add(g); return g;
}
// flat-roof shop / office with parapet, awning, big windows, blank sign board (no brands)
export function shop(scene, x, z, o = {}) {
  const w = o.w || 9, d = o.d || 7, h = o.h || 4, ry = o.ry || 0, g = new THREE.Group(), wall = o.wall || P.concrete;
  g.add(at(mesh(B(w, h, d), wall), 0, h / 2, 0));
  g.add(at(mesh(B(w + 0.2, 0.5, d + 0.2), new THREE.Color(wall).offsetHSL(0, 0, -0.08).getStyle()), 0, h + 0.1, 0));
  const floors = o.floors || 1;
  for (let f = 0; f < floors; f++) for (let i = 0; i < Math.floor(w / 2); i++) { const wx = -w / 2 + 1.2 + i * 2; if (wx > w / 2 - 0.8) break; const lit = o.litAt && o.litAt(f, i);
    g.add(at(mesh(B(1.4, f === 0 ? 2.2 : 1.3, 0.1), lit ? '#F2C266' : P.glass, { r: 0.15, m: 0.3, e: lit ? '#F0B04A' : '#000' }), wx, f === 0 ? 1.4 : 1 + f * (h / floors) + 0.3, d / 2 + 0.03)); }
  for (let f = 0; f < floors; f++) for (let i = 0; i < Math.floor(d / 2); i++) { const wz = -d / 2 + 1.2 + i * 2; if (wz > d / 2 - 0.8) break;
    g.add(at(mesh(B(0.1, f === 0 ? 1.6 : 1.3, 1.3), P.glass, { r: 0.15, m: 0.3 }), w / 2 + 0.03, f === 0 ? 1.6 : 1 + f * (h / floors) + 0.3, wz)); }
  if (o.awning) { g.add(at(mesh(B(w * 0.8, 0.08, 1.6), o.awning), 0, 2.9, d / 2 + 0.75, 0, 0.25)); }
  if (o.sign !== false) g.add(at(mesh(B(w * 0.5, 0.6, 0.12), o.signCol || '#E9E3D3'), 0, h - 0.5, d / 2 + 0.07));
  if (o.ac) { g.add(at(mesh(B(1.2, 0.7, 0.9), '#B7B9B4', { m: 0.3 }), w * 0.25, h + 0.6, -d * 0.2)); }
  at(g, x, 0, z, ry); scene.add(g); return g;
}
export function concreteWall(scene, x, z, len, axis = 'x', o = {}) {
  const h = o.h || 2.2, t = 0.35, g = new THREE.Group(); const n = Math.max(1, Math.round(len / 2));
  for (let i = 0; i < n; i++) { const c = new THREE.Color(P.concrete).offsetHSL(0, 0, rr(-0.04, 0.02)).getStyle(); const seg = len / n;
    if (o.gapAt && o.gapAt(i)) continue;
    const dmg = o.damaged && o.damaged(i);
    g.add(at(mesh(B(seg - 0.06, dmg ? h * 0.55 : h, t), c), -len / 2 + seg * (i + 0.5), (dmg ? h * 0.55 : h) / 2, 0));
    if (!dmg) g.add(at(mesh(B(seg, 0.12, t + 0.08), P.concrete2), -len / 2 + seg * (i + 0.5), h + 0.04, 0));
    if (rr(0, 1) > 0.5) g.add(at(mesh(B(rr(0.2, 0.6), rr(0.4, 0.9), 0.02), P.concreteD), -len / 2 + seg * (i + 0.5) + rr(-0.5, 0.5), rr(0.4, 1.2), t / 2 + 0.01));
  }
  for (let i = 0; i <= n; i++) if (!(o.gapAt && (o.gapAt(i) || o.gapAt(i - 1)))) g.add(at(mesh(B(0.42, h + 0.25, 0.5), P.concrete2), -len / 2 + (len / n) * i, (h + 0.25) / 2, 0));
  at(g, x, 0, z, axis === 'x' ? 0 : Math.PI / 2); scene.add(g); return g;
}
export function barricade(scene, x, z, len = 2, ry = 0) { const g = new THREE.Group();
  [[-0.5, 0.35], [0.4, -0.3], [0, 0.1], [0.2, 0.55]].forEach(([y, rz], i) => g.add(at(mesh(B(len + 0.4, 0.22, 0.08), pick([P.wood, P.wood2, P.woodGrey])), 0, 0.9 + y, i % 2 ? 0.05 : -0.05, 0, 0, rz * 0.4)));
  [-len / 2, len / 2].forEach(px => g.add(at(mesh(B(0.14, 1.9, 0.14), P.woodD), px, 0.95, 0))); at(g, x, 0, z, ry); scene.add(g); return g; }
export function woodFence(scene, x, z, len, ry = 0, broken = false) { const g = new THREE.Group();
  for (let i = 0; i <= len; i += 2) g.add(at(mesh(B(0.12, 1.2, 0.12), P.woodD), -len / 2 + i, 0.6, 0));
  [0.4, 0.9].forEach(y => g.add(at(mesh(B(len, 0.1, 0.05), P.woodGrey), 0, y, 0)));
  for (let i = 0.2; i < len; i += 0.22) if (!broken || rr(0, 1) > 0.3) g.add(at(mesh(B(0.14, rr(1.0, 1.15), 0.03), pick([P.woodGrey, '#9A8E7C', '#8A7F6E'])), -len / 2 + i, 0.55, 0.04));
  at(g, x, 0, z, ry); scene.add(g); return g; }
export function cabin(scene, x, z, o = {}) { return house(scene, x, z, { wall: P.wood, roof: P.roof, w: o.w || 6, d: o.d || 5, h: o.h || 2.8, chimney: true, porch: o.porch ?? true, windows: o.lit ? 'lit' : 'clean', lightsOn: o.lit, ...o }); }
export function greenhouse(scene, x, z, w = 4.5, d = 3, h = 2.2) {
  const g = new THREE.Group(); const glass = mat('#CFE6EC', { t: true, op: 0.32, r: 0.1, m: 0.1 });
  g.add(at(mesh(B(w, 0.3, d), P.wood2), 0, 0.15, 0));
  const pane = new THREE.Mesh(B(w, h, d), glass); pane.position.y = 0.3 + h / 2; g.add(pane);
  for (let i = 0; i <= 4; i++) { const px = -w / 2 + (w / 4) * i; [d / 2, -d / 2].forEach(pz => g.add(at(mesh(B(0.08, h, 0.08), P.trim), px, 0.3 + h / 2, pz))); }
  const rp = new THREE.Mesh(B(w, 0.05, Math.hypot(d / 2, 0.8)), glass);
  [[-1, 1], [1, -1]].forEach(([s1, s2]) => { const m = rp.clone(); at(m, 0, 0.3 + h + 0.4, s1 * d / 4, 0, s2 * Math.atan2(0.8, d / 2)); g.add(m); });
  g.add(at(mesh(B(w + 0.1, 0.1, 0.1), P.trim), 0, 0.3 + h + 0.8, 0));
  for (let i = 0; i < 8; i++) g.add(at(mesh(new THREE.ConeGeometry(0.25, 0.6, 5), pick(P.leaf)), rr(-w / 2 + 0.5, w / 2 - 0.5), 0.6, rr(-d / 2 + 0.5, d / 2 - 0.5)));
  at(g, x, 0, z); scene.add(g); return g;
}
export function waterTank(scene, x, z, n = 2) { for (let i = 0; i < n; i++) { const g = new THREE.Group(); g.add(at(mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 12), '#4F7C9E', { r: 0.5 }), 0, 1.1, 0)); g.add(at(mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.08, 12), '#3F6684'), 0, 2.2, 0)); [0.6, 1.5].forEach(h => g.add(at(mesh(new THREE.CylinderGeometry(0.77, 0.77, 0.05, 12), '#3F6684'), 0, h, 0))); at(g, x + i * 1.7, 0, z); scene.add(g); } }
export function gardenBed(scene, x, z, w = 3.5, d = 1.2) { const g = new THREE.Group(); g.add(at(mesh(B(w, 0.35, d), P.wood2), 0, 0.17, 0)); g.add(at(mesh(B(w - 0.15, 0.06, d - 0.15), P.mud), 0, 0.36, 0)); for (let i = 0.4; i < w - 0.3; i += 0.55) for (let k = -1; k <= 1; k += 2) g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.18, 0), 0.03), pick(['#6E9A45', '#7FA84E', '#5D8A3C'])), -w / 2 + i, 0.5, k * d * 0.22)); at(g, x, 0, z); scene.add(g); return g; }
export function generatorShed(scene, x, z, o = {}) { const g = new THREE.Group();
  g.add(at(mesh(B(3, 0.15, 2.4), P.concrete2), 0, 0.07, 0));
  [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.1], [1.4, 1.1]].forEach(([a, b]) => g.add(at(mesh(B(0.12, b < 0 ? 2.4 : 1.9, 0.12), P.woodD), a, b < 0 ? 1.2 : 0.95, b)));
  g.add(at(mesh(B(3.3, 0.06, 2.8), '#5B6B4E', { ds: true }), 0, 2.15, 0, 0, 0.19));
  const gen = new THREE.Group(); gen.add(at(mesh(RB(1.2, 0.75, 0.75, 0.05), P.yellowGen, { r: 0.5, m: 0.2 }), 0, 0.5, 0)); gen.add(at(mesh(B(1.3, 0.08, 0.85), '#2E2E2E', { m: 0.4 }), 0, 0.12, 0)); gen.add(at(mesh(B(0.4, 0.3, 0.05), '#2E2E2E'), -0.2, 0.55, 0.4)); gen.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6), '#444'), 0.45, 0.95, -0.2));
  at(gen, 0, 0, 0.2); g.add(gen); barrel(g, 1.0, -0.6, '#8C3A2E'); barrel(g, 0.6, -0.8, '#8C3A2E');
  at(g, x, 0, z, o.ry || 0); scene.add(g); return g; }
export function watchtower(scene, x, z, s = 1) { const g = new THREE.Group(); const h = 4.2 * s, w = 2.2 * s;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(at(mesh(B(0.18, h, 0.18), P.woodD), a * w / 2, h / 2, b * w / 2)));
  [[0, 1], [0, -1]].forEach(([a, b]) => { g.add(at(mesh(B(Math.hypot(w, h * 0.8), 0.1, 0.1), P.wood2), 0, h * 0.45, b * w / 2, 0, 0, Math.atan2(h * 0.8, w))); g.add(at(mesh(B(0.1, 0.1, Math.hypot(w, h * 0.8)), P.wood2), b * w / 2, h * 0.45, 0, 0, Math.atan2(h * 0.8, w))); });
  g.add(at(mesh(B(w + 0.5, 0.18, w + 0.5), P.wood), 0, h, 0));
  [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([a, b]) => g.add(at(mesh(B(a ? 0.08 : w + 0.5, 0.9, b ? 0.08 : w + 0.5), P.wood2), a * (w / 2 + 0.25), h + 0.55, b * (w / 2 + 0.25))));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(at(mesh(B(0.12, 1.9, 0.12), P.woodD), a * (w / 2 + 0.2), h + 1, b * (w / 2 + 0.2))));
  const rf = new THREE.ConeGeometry((w + 1.0) * 0.72, 1.2 * s, 4); rf.rotateY(Math.PI / 4); g.add(at(mesh(rf, P.roof), 0, h + 2.5, 0));
  at(g, x, 0, z); scene.add(g); return g; }
export function floodlight(scene, x, z, target, o = {}) {
  const h = o.h || 5, g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.09, 0.12, h, 6), '#3E4245', { m: 0.5 }), 0, h / 2, 0));
  const head = new THREE.Group(); head.add(mesh(B(0.7, 0.45, 0.35), '#2F3336', { m: 0.4 })); head.add(at(mesh(B(0.6, 0.36, 0.04), o.on ? '#FFF2C8' : '#888', { e: o.on ? '#FFE7A6' : '#000', ei: 3 }), 0, 0, 0.19));
  head.position.set(0, h, 0); g.add(head); at(g, x, 0, z); scene.add(g);
  head.lookAt(new THREE.Vector3(target.x - x, target.y - 0, target.z - z).add(new THREE.Vector3(0, 0, 0)).normalize().multiplyScalar(10).add(new THREE.Vector3(0, h, 0)));
  if (o.on) {
    const sl = new THREE.SpotLight('#FFE4A8', o.i || 220, o.dist || 28, o.angle || 0.5, 0.5, 1.6); sl.position.set(x, h, z); sl.target.position.copy(target);
    sl.castShadow = !!o.shadow; if (o.shadow) { sl.shadow.mapSize.set(1024, 1024); sl.shadow.bias = -0.0008; }
    scene.add(sl, sl.target);
    if (o.cone !== false) { // fake volumetric beam (additive, no depth write)
      const len = new THREE.Vector3(x, h, z).distanceTo(target); const cg = new THREE.ConeGeometry(Math.tan(o.angle || 0.5) * len, len, 16, 1, true); cg.translate(0, -len / 2, 0); cg.rotateX(-Math.PI / 2);
      const cone = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: '#FFE2A0', transparent: true, opacity: o.beam ?? 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      cone.position.set(x, h, z); cone.lookAt(target); scene.add(cone);
    }
  }
  return g;
}

// ---------- characters (low-poly, ~7 heads tall, chamfered parts) ----------
// kind: rook | walker | runner | brute | crawler | screamer | bloater | survivor
export function human(scene, x, z, kind = 'rook', o = {}) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const Z = kind !== 'rook' && kind !== 'survivor';
  const k = o.s || (kind === 'brute' ? 1.32 : 1);
  const skin = Z ? pick([P.zskin, '#A3B08A', '#93A27E']) : P.skin;
  const shirt = o.shirt || { rook: P.jacket, survivor: '#7C6A55', walker: pick(['#6E5F78', '#5D6E80', '#7A6A55', '#6A5A4E']), runner: pick(['#4F6478', '#5E6A52']), brute: '#7E3D35', crawler: '#5E5048', screamer: '#77794E', bloater: '#5F6B4E' }[kind];
  const pants = o.pants || (kind === 'rook' ? P.pants : pick(['#3E3F48', '#4A4438', '#3B4552']));
  const lean = { walker: 0.22, runner: 0.38, brute: 0.12, screamer: 0.05, bloater: 0.1 }[kind] || 0;
  const ph = o.phase ?? rr(0, 6.28), stride = o.stride ?? (Z ? 0.35 : 0.25);
  // legs
  [-1, 1].forEach((sd, i) => { const leg = new THREE.Group(); leg.position.set(0.11 * sd * k, 0.95 * k, 0);
    leg.add(at(mesh(RB(0.17 * k, 0.48 * k, 0.19 * k, 0.03), pants), 0, -0.24 * k, 0)); leg.add(at(mesh(RB(0.15 * k, 0.45 * k, 0.17 * k, 0.03), pants), 0, -0.66 * k, 0.01));
    leg.add(at(mesh(RB(0.17 * k, 0.12 * k, 0.28 * k, 0.03), P.boots), 0, -0.9 * k, 0.05 * k)); leg.rotation.x = Math.sin(ph + i * Math.PI) * stride; body.add(leg); });
  const torso = new THREE.Group(); torso.position.y = 0.98 * k; torso.rotation.x = lean; body.add(torso);
  const tg = RB(0.46 * k * (kind === 'bloater' ? 1.25 : 1), 0.6 * k, 0.26 * k * (kind === 'bloater' ? 1.6 : 1), 0.05);
  torso.add(at(mesh(tg, shirt), 0, 0.33 * k, kind === 'bloater' ? 0.05 : 0));
  torso.add(at(mesh(RB(0.44 * k, 0.12 * k, 0.24 * k, 0.03), pants), 0, 0.02 * k, 0));
  if (kind === 'bloater') torso.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.34, 1), 0.03), '#8C9A6E'), 0, 0.3, 0.2));
  if (kind === 'rook') { torso.add(at(mesh(RB(0.5 * k, 0.12 * k, 0.3 * k, 0.04), o.scarf || '#E8761C'), 0, 0.6 * k, 0.01)); torso.add(at(mesh(RB(0.1, 0.32, 0.04, 0.02), o.scarf || '#D9681A'), 0.1, 0.42, 0.15, 0, 0, 0.15));
    torso.add(at(mesh(RB(0.36, 0.48, 0.2, 0.05), P.pack), 0, 0.36, -0.22)); torso.add(at(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8).rotateZ(Math.PI / 2), '#6B6B4E'), 0, 0.66, -0.24));
    torso.add(at(mesh(B(0.47, 0.06, 0.27), '#3B3127'), 0, 0.08, 0)); [-1, 1].forEach(sd => torso.add(at(mesh(B(0.12, 0.12, 0.03), P.jacketD), 0.12 * sd, 0.22, 0.14))); }
  if (Z && R() > 0.4) torso.add(at(mesh(B(0.2, 0.18, 0.02), '#4A3B32'), rr(-0.1, 0.1), rr(0.2, 0.5), 0.135)); // grime patch
  if (o.armored) { torso.add(at(mesh(B(0.5, 0.36, 0.06), '#7D7F7A', { m: 0.5, r: 0.5 }), 0, 0.4, 0.15, 0, 0.1)); torso.add(at(mesh(B(0.42, 0.3, 0.05), P.rust, { m: 0.4, r: 0.6 }), 0, 0.38, -0.16)); torso.add(at(mesh(B(0.2, 0.08, 0.3), '#6E706B', { m: 0.5 }), 0.3, 0.62, 0)); torso.add(at(mesh(B(0.2, 0.08, 0.3), '#6E706B', { m: 0.5 }), -0.3, 0.62, 0)); }
  // head
  const head = new THREE.Group(); head.position.set(0, 0.68 * k, Z ? 0.06 : 0); head.rotation.x = Z ? -0.15 + (kind === 'screamer' ? -0.4 : 0) : 0; head.rotation.z = Z ? rr(-0.25, 0.25) : 0; torso.add(head);
  head.add(at(mesh(RB(0.08, 0.1, 0.08, 0.02), skin), 0, 0.03, 0));
  head.add(at(mesh(RB(0.24 * k, 0.28 * k, 0.26 * k, 0.05, 2), skin), 0, 0.2 * k, 0));
  [-1, 1].forEach(sd => head.add(at(mesh(B(0.04, Z ? 0.03 : 0.04, 0.02), Z ? '#D9DCC4' : '#2B2622'), 0.055 * sd * k, 0.24 * k, 0.13 * k)));
  head.add(at(mesh(B(0.04, 0.06, 0.04), Z ? P.zskinD : '#D49F7A'), 0, 0.19 * k, 0.14 * k));
  if (Z) head.add(at(mesh(B(kind === 'screamer' ? 0.1 : 0.08, kind === 'screamer' ? 0.09 : 0.03, 0.02), '#2E2422'), 0, 0.11 * k, 0.13 * k));
  if (kind === 'rook') { head.add(at(mesh(new THREE.CylinderGeometry(0.135, 0.14, 0.12, 10, 1), o.cap || P.cap), 0, 0.37, 0)); head.add(at(mesh(B(0.22, 0.03, 0.14), o.cap || '#4C6A3A'), 0, 0.32, 0.17));
    head.add(at(mesh(B(0.05, 0.025, 0.02), '#F4F0E6'), 0.09, 0.17, 0.135)); }
  else head.add(at(mesh(RB(0.25 * k, 0.08 * k, 0.27 * k, 0.03), pick(['#3B2F27', '#5A4636', '#2D2826', '#6E6A60'])), 0, 0.33 * k, -0.01));
  if (o.armored) head.add(at(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 8), '#6E706B', { m: 0.55, r: 0.45 }), 0, 0.36, 0));
  // arms
  [-1, 1].forEach((sd, i) => { const arm = new THREE.Group(); arm.position.set(0.28 * sd * k, 0.58 * k, 0);
    const bare = Z && R() > 0.6; arm.add(at(mesh(RB(0.13 * k, 0.32 * k, 0.14 * k, 0.03), bare ? skin : shirt), 0, -0.15 * k, 0));
    const fore = new THREE.Group(); fore.position.y = -0.3 * k; arm.add(fore); fore.add(at(mesh(RB(0.12 * k, 0.3 * k, 0.13 * k, 0.03), Z || kind === 'rook' && false ? skin : (Z ? skin : shirt)), 0, -0.14 * k, 0)); fore.add(at(mesh(RB(0.1 * k, 0.11 * k, 0.11 * k, 0.03), skin), 0, -0.33 * k, 0));
    if (Z && kind !== 'crawler') { arm.rotation.x = -1.2 + rr(-0.15, 0.2) + lean * 0.5; fore.rotation.x = -0.15; arm.rotation.z = sd * 0.08; }
    else if (o.swing && i === 1) { arm.rotation.x = -2.2; arm.rotation.z = 0.3; fore.rotation.x = -0.4; }
    else { arm.rotation.x = Math.sin(ph + i * Math.PI + Math.PI) * stride * 0.8; fore.rotation.x = -0.25; arm.rotation.z = sd * 0.06; }
    if (kind === 'rook' && i === 1 && o.weapon !== false) { const cb = new THREE.Group(); cb.add(at(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6), '#6E767C', { m: 0.7, r: 0.4 }), 0, -0.3, 0)); cb.add(at(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 6), '#6E767C', { m: 0.7, r: 0.4 }), 0, 0.17, 0.05, 0, 0.7)); at(cb, 0, -0.36 * k, 0.05, 0, Math.PI / 2 + (o.swing ? 0.3 : 0.9)); fore.add(cb); }
    torso.add(arm); });
  if (kind === 'crawler') { body.rotation.x = 1.35; body.position.y = 0.32; body.position.z = -0.4; }
  const sc = o.scale || 1; g.scale.setScalar(sc); g.userData.char = kind;
  at(g, x, o.y || 0, z, o.ry ?? 0); g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(g); return g;
}
// blob contact shadow for low tier / grounding
export function blob(scene, x, z, r = 0.5, op = 0.35) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: op, depthWrite: false })); m.position.set(x, 0.04, z); scene.add(m); return m; }
// dashed ground ring decal (noise radius, coverage)
export function ring(scene, x, z, r, color = '#E8761C', op = 0.8, dash = true, fill = 0.08) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512; const c = cv.getContext('2d');
  c.fillStyle = color; c.globalAlpha = fill; c.beginPath(); c.arc(256, 256, 250, 0, 7); c.fill(); c.globalAlpha = op; c.strokeStyle = color; c.lineWidth = 7; if (dash) c.setLineDash([26, 20]); c.beginPath(); c.arc(256, 256, 248, 0, 7); c.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); m.position.set(x, 0.07, z); scene.add(m); return m;
}
// world-space → screen-space for HTML overlays
export function toScreen(v, cam, w, h) { const p = v.clone().project(cam); return [(p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h]; }

// ---------- v3 sample additions ----------
// Blood pool decal: irregular, darkened at the core, slightly glossy. Stylized (no gibs).
export function bloodPool(scene, x, z, r = 1, seed = 1) {
  const rnd = rng(seed * 97 + 13), cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
  const blob = (cx, cy, rad, col, a) => { c.globalAlpha = a; c.fillStyle = col; c.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20 * 6.283, rr2 = rad * (0.75 + rnd() * 0.4); c.lineTo(cx + Math.cos(t) * rr2, cy + Math.sin(t) * rr2); } c.fill(); };
  blob(128, 128, 70, '#5E0B0B', 0.85); blob(128 + (rnd() - 0.5) * 30, 128 + (rnd() - 0.5) * 30, 44, '#3E0606', 0.9);
  for (let i = 0; i < 14; i++) { const a = rnd() * 6.283, d = 70 + rnd() * 45; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 4 + rnd() * 10, '#650D0D', 0.85); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.25, metalness: 0.1 }));
  m.position.set(x, 0.075, z); m.rotation.y = rnd() * 6; m.receiveShadow = true; scene.add(m); return m;
}
// Blood spray: droplets along an arc from the impact point.
export function bloodSpray(scene, from, dir, n = 20) {
  const g = new THREE.IcosahedronGeometry(0.05, 0), m = new THREE.MeshStandardMaterial({ color: '#7A0E0E', roughness: 0.3 });
  const im = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(), D = dir.clone().normalize();
  for (let i = 0; i < n; i++) { const t = R() * 0.9; const p = from.clone().add(D.clone().multiplyScalar(t * 1.6)).add(new THREE.Vector3(rr(-0.25, 0.25), rr(-0.1, 0.35) - t * t * 0.9, rr(-0.3, 0.3)));
    d.position.copy(p); const s = rr(0.6, 1.8) * (1 - t * 0.5); d.scale.set(s, s, s * rr(1, 2.2)); d.lookAt(p.clone().add(D)); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
  im.castShadow = true; scene.add(im); return im;
}
// "More realistic" pass: smooth-shaded characters, subtle surface grain on everything, slightly glossier metals.
export function realism(scene) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); const img = c.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) { const v = 205 + Math.floor((hash(i % 128, Math.floor(i / 128)) * 0.6 + vnoise((i % 128) / 9, Math.floor(i / 128) / 9) * 0.4) * 50); img.data.set([v, v, v, 255], i * 4); }
  c.putImageData(img, 0, 0); const grain = new THREE.CanvasTexture(cv); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.colorSpace = THREE.SRGBColorSpace;
  const cache = new Map();
  scene.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial || o.material.map || o.material.transparent || o.isInstancedMesh) return;
    let inChar = false; for (let p = o.parent; p; p = p.parent) if (p.userData.char) { inChar = true; break; }
    const k = o.material.uuid + inChar;
    if (!cache.has(k)) { const m2 = o.material.clone(); if (inChar) { m2.flatShading = false; m2.roughness = Math.min(m2.roughness, 0.8); } else if (!m2.vertexColors) m2.map = grain; m2.needsUpdate = true; cache.set(k, m2); }
    o.material = cache.get(k);
  });
}

// ---------- v4 additions: dog, weather, base upgrades, trader ----------
export function dog(scene, x, z, ry = 0, o = {}) {
  const g = new THREE.Group(), fur = o.fur || '#8A6440', furD = o.furD || '#5E432B', belly = '#C9A47A';
  g.add(at(mesh(RB(0.32, 0.3, 0.78, 0.07, 2), fur), 0, 0.52, 0));
  g.add(at(mesh(RB(0.28, 0.12, 0.6, 0.05), belly), 0, 0.4, 0.02));
  const neck = new THREE.Group(); neck.position.set(0, 0.62, 0.36); neck.rotation.x = o.growl ? 0.35 : -0.25; g.add(neck);
  neck.add(at(mesh(RB(0.22, 0.24, 0.24, 0.05, 2), fur), 0, 0.08, 0.1));
  neck.add(at(mesh(RB(0.14, 0.12, 0.2, 0.04), furD), 0, 0.02, 0.28));
  neck.add(at(mesh(B(0.07, 0.05, 0.04), '#1E1A17'), 0, 0.06, 0.39));
  [-1, 1].forEach(sd => { neck.add(at(mesh(new THREE.ConeGeometry(0.06, 0.16, 4), furD), sd * 0.08, 0.26, 0.06, 0, 0, sd * -0.3)); neck.add(at(mesh(B(0.03, 0.03, 0.02), '#1A1A1A'), sd * 0.06, 0.12, 0.22)); });
  if (o.collar !== false) neck.add(at(mesh(new THREE.TorusGeometry(0.12, 0.025, 4, 10), o.collar || '#E8761C'), 0, -0.02, 0.0, 0, Math.PI / 2));
  [[-0.11, 0.28], [0.11, 0.28], [-0.11, -0.28], [0.11, -0.28]].forEach(([a, b], i) => g.add(at(mesh(RB(0.09, 0.42, 0.1, 0.03), i < 2 ? fur : furD), a, 0.21, b, 0, (i % 2 ? 1 : -1) * (o.run ? 0.5 : 0.08))));
  g.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.4, 5), fur), 0, 0.7, -0.48, 0, o.growl ? 0.4 : -0.7));
  g.userData.char = 'dog'; g.scale.setScalar(o.s || 1); at(g, x, 0, z, ry); g.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); scene.add(g); return g;
}
export function rain(scene, area, n = 5000, top = 14) {
  const geo = new THREE.BoxGeometry(0.012, 0.55, 0.012);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#C8D3DA', transparent: true, opacity: 0.45, depthWrite: false }), n); const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.set(rr(area[0], area[2]), rr(0.2, top), rr(area[1], area[3])); d.rotation.set(0.12, 0, 0.08); d.updateMatrix(); im.setMatrixAt(i, d.matrix); }
  scene.add(im); return im;
}
export function puddle(scene, x, z, r = 1, seed = 3) {
  const rnd = rng(seed), shape = new THREE.Shape(); for (let i = 0; i <= 16; i++) { const t = i / 16 * 6.283, q = r * (0.7 + rnd() * 0.4); i ? shape.lineTo(Math.cos(t) * q, Math.sin(t) * q * 0.75) : shape.moveTo(Math.cos(t) * q, Math.sin(t) * q * 0.75); }
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4E5A60', roughness: 0.04, metalness: 0.35, transparent: true, opacity: 0.85 }));
  m.position.set(x, 0.07, z); m.rotation.y = rnd() * 6; m.receiveShadow = true; scene.add(m);
  for (let i = 0; i < 3; i++) ring(scene, x + rr(-r * 0.5, r * 0.5), z + rr(-r * 0.4, r * 0.4), rr(0.12, 0.25), '#DDE6EA', 0.7, false, 0);
  return m;
}
export function solarPanels(scene, x, z, n = 3, ry = 0) { const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const p = new THREE.Group(); p.add(at(mesh(B(1.5, 0.06, 1.0), '#26364A', { r: 0.2, m: 0.5 }), 0, 0, 0)); for (let k = -1; k <= 1; k++) p.add(at(mesh(B(0.02, 0.07, 1.0), '#9AA0A6', { m: 0.6 }), k * 0.5, 0, 0)); p.rotation.x = -0.5; p.position.set(i * 1.7, 1.0, 0); g.add(p);
    [-0.6, 0.6].forEach(dx => g.add(at(mesh(B(0.06, 1.0, 0.06), '#7E8286', { m: 0.5 }), i * 1.7 + dx, 0.5, 0.2))); }
  at(g, x, 0, z, ry); scene.add(g); return g; }
export function cart(scene, x, z, ry = 0) { const g = new THREE.Group();
  g.add(at(mesh(B(2.0, 0.6, 1.2), P.wood2), 0, 0.75, 0)); [-1, 1].forEach(sd => { const w = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 10); w.rotateX(Math.PI / 2); g.add(at(mesh(w, '#3B3128'), 0, 0.42, sd * 0.66)); });
  g.add(at(mesh(B(1.3, 0.08, 0.08), P.woodD), 1.55, 0.6, 0)); [-0.9, 0.9].forEach(dx => g.add(at(mesh(B(0.07, 1.2, 0.07), P.woodD), dx, 1.6, 0)));
  g.add(at(mesh(B(2.2, 0.06, 1.5), '#4F7C7A', { ds: true }), 0, 2.2, 0, 0, 0.12)); crate(g, -0.5, 0, 1.05, 0.6, 0.2); crate(g, 0.3, 0.1, 1.05, 0.55, -0.3); barrel(g, 0.7, -0.2, '#3F5E77', 1.05);
  at(g, x, 0, z, ry); scene.add(g); return g; }

// ---------- v5 additions: water, boats, vehicles, farming, fishing, grid ----------
export function water(scene, x, z, w, d, y = -0.3, o = {}) {
  const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w / 1.5), Math.ceil(d / 1.5)).rotateX(-Math.PI / 2);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.7 + p.getZ(i) * 0.4) * 0.05 + (hash(p.getX(i), p.getZ(i)) - 0.5) * 0.05);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: o.color || '#3F7391', roughness: 0.08, metalness: 0.25, transparent: true, opacity: o.op ?? 0.88, flatShading: true }));
  m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m;
}
// hull helper: extruded side profile, length along x
function hullGeo(L, W, H, bow = 0.8) { const sh = new THREE.Shape(); sh.moveTo(-L / 2, H); sh.lineTo(L / 2 + bow * 0.3, H); sh.lineTo(L / 2 - bow * 0.2, H * 0.25); sh.lineTo(L / 2 - bow, 0); sh.lineTo(-L / 2 + 0.2, 0); sh.lineTo(-L / 2, H * 0.3); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 }); g.translate(0, 0, -W / 2);
  const pp = g.attributes.position; for (let i = 0; i < pp.count; i++) { const y = pp.getY(i), t = 1 - Math.min(1, y / H); pp.setZ(i, pp.getZ(i) * (1 - t * 0.45)); const xb = (pp.getX(i) - L / 4) / (L / 2); if (xb > 0) pp.setZ(i, pp.getZ(i) * (1 - Math.min(1, xb) * 0.75)); } g.computeVertexNormals(); return g; }
export function boat(scene, x, z, kind = 'rowboat', ry = 0, o = {}) {
  const g = new THREE.Group(), y = o.y ?? -0.45;
  if (kind === 'raft') {
    for (let i = 0; i < 6; i++) g.add(at(mesh(new THREE.CylinderGeometry(0.2, 0.2, 3.2, 7).rotateZ(Math.PI / 2), pick(['#7E5F45', '#8A6A4C', '#6E523B'])), 0, 0.35, -1 + i * 0.4));
    [-1.2, 1.2].forEach(px => [-0.9, 0.9].forEach(pz => g.add(at(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.6, 10).rotateX(Math.PI / 2), '#3F5E77', { m: 0.3 }), px, 0.15, pz))));
    g.add(at(mesh(B(0.08, 1.6, 0.08), P.woodD), -1, 1.2, 0)); g.add(at(mesh(B(0.04, 1.0, 1.2), '#C9BFA8', { ds: true }), -0.98, 1.4, 0)); crate(g, 0.6, 0.2, 0.55, 0.5);
  }
  if (kind === 'rowboat') {
    g.add(mesh(hullGeo(3.6, 1.3, 0.7, 0.9), o.col || '#4F7C9E')); g.add(at(mesh(B(2.9, 0.04, 0.95), '#7A5A3C'), -0.25, 0.77, 0)); g.add(at(mesh(B(3.4, 0.08, 0.1), '#E9E4D6'), 0, 0.78, 0.66)); g.add(at(mesh(B(3.4, 0.08, 0.1), '#E9E4D6'), 0, 0.78, -0.66));
    [-0.8, 0.5].forEach(px => g.add(at(mesh(B(0.3, 0.06, 1.15), P.wood), px, 0.84, 0))); [-1, 1].forEach(sd => g.add(at(mesh(B(1.8, 0.05, 0.08), P.woodD), 0, 0.78, sd * 0.68, 0.25 * sd)));
  }
  if (kind === 'motorboat') {
    g.add(mesh(hullGeo(5.2, 1.9, 0.95, 1.4), o.col || '#E9E4D6', { r: 0.4 })); g.add(at(mesh(B(4.6, 0.12, 1.7), '#9A7A58'), -0.1, 0.9, 0));
    g.add(at(mesh(B(0.9, 0.55, 1.4), '#D9D3C4'), 0.8, 1.2, 0)); g.add(at(mesh(B(0.1, 0.45, 1.3), P.glass, { r: 0.1, m: 0.3 }), 1.25, 1.55, 0, 0, 0, 0.5));
    g.add(at(mesh(B(0.4, 0.8, 0.35), '#2E3133', { m: 0.4 }), -2.6, 0.75, 0)); g.add(at(mesh(B(0.5, 0.06, 1.9), o.stripe || '#E8761C'), 0.4, 0.62, 0)); crate(g, -1.4, -0.3, 0.95, 0.55); crate(g, -1.4, 0.35, 0.95, 0.55);
  }
  if (kind === 'trawler') {
    g.add(mesh(hullGeo(9, 3.2, 1.8, 2.2), o.col || '#8A3E32', { r: 0.6 })); g.add(at(mesh(B(8.2, 0.16, 2.9), '#7E6A55'), 0, 1.75, 0));
    g.add(at(mesh(B(2.4, 1.8, 2.4), '#E2DCCD'), 1.4, 2.7, 0)); g.add(at(mesh(B(2.6, 0.12, 2.6), '#4F7C7A'), 1.4, 3.66, 0)); [0.6, 2.2].forEach(px => g.add(at(mesh(B(0.7, 0.5, 0.06), P.glass, { r: 0.1 }), px, 3.0, 1.22)));
    g.add(at(mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), '#5A5A55'), -1.6, 4, 0)); g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), '#5A5A55'), -2.8, 3.4, 0, 0, 0, 0.9));
    g.add(at(mesh(B(1.4, 0.5, 1.6), '#556B56', { r: 1 }), -3, 2.05, 0)); for (let i = 0; i < 3; i++) crate(g, -0.8 - i * 0.7, 0.9, 1.83, 0.6);
    g.add(at(mesh(new THREE.TorusGeometry(0.3, 0.07, 5, 10), '#E8761C'), 2.7, 2.6, 1.25));
  }
  if (o.wake) for (let i = 1; i <= 3; i++) ring(g, -i * 1.6 - 2, 0, 0.6 + i * 0.5, '#FFFFFF', 0.35, false, 0.12).position.y = -y - 0.25;
  at(g, x, y, z, ry); g.rotation.z = o.tilt || 0; scene.add(g); return g;
}
export function dock(scene, x, z, len = 10, ry = 0, wid = 2.2) { const g = new THREE.Group();
  for (let i = 0; i < len / 0.35; i++) g.add(at(mesh(B(wid, 0.08, 0.3), pick([P.wood, P.wood2, P.woodGrey])), 0, 0.35, -i * 0.35));
  for (let i = 0; i <= len; i += 2.5) [-1, 1].forEach(sd => g.add(at(mesh(new THREE.CylinderGeometry(0.1, 0.12, 2, 6), P.woodD), sd * (wid / 2 - 0.05), -0.6, -i)));
  [-1, 1].forEach(sd => g.add(at(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 6), P.woodD), sd * (wid / 2 - 0.05), 0.55, -len + 0.2)));
  at(g, x, 0, z, ry); scene.add(g); return g; }
export function lighthouse(scene, x, z, h = 9, on = false) { const g = new THREE.Group();
  for (let i = 0; i < 4; i++) g.add(at(mesh(new THREE.CylinderGeometry(1.1 - (i + 1) * 0.12, 1.1 - i * 0.12, h / 4, 10), i % 2 ? '#B8443A' : '#ECE7DC'), 0, h / 8 + i * h / 4, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.15, 10), '#3A3A38'), 0, h, 0)); g.add(at(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 8), on ? '#FFE8A8' : '#9FB7C2', { e: on ? '#FFD27A' : '#000', ei: 2, r: 0.2 }), 0, h + 0.5, 0)); g.add(at(mesh(new THREE.ConeGeometry(0.7, 0.7, 8), '#3A3A38'), 0, h + 1.25, 0));
  at(g, x, 0, z); scene.add(g); return g; }
export function bridge(scene, x, z, len = 14, ry = 0, broken = true) { const g = new THREE.Group();
  for (let i = 0; i < len; i += 2) { if (broken && i >= len * 0.45 && i < len * 0.62) continue; g.add(at(mesh(B(2, 0.35, 4.4), P.concrete2), -len / 2 + i + 1, 1.4, 0)); }
  if (broken) g.add(at(mesh(B(2, 0.35, 4.4), P.concrete2), -len / 2 + len * 0.5, 0.2, 0.3, 0.2, 0.15, 0.6));
  for (let i = 0; i <= len; i += 4.6) g.add(at(mesh(B(0.8, 2.6, 0.8), P.concreteD), -len / 2 + i, 0.1, 0));
  [-2.1, 2.1].forEach(pz => { for (let i = 0; i < len; i += 2) { if (broken && i >= len * 0.45 && i < len * 0.62) continue; g.add(at(mesh(B(2, 0.5, 0.12), '#7E8286', { m: 0.4 }), -len / 2 + i + 1, 1.8, pz)); } });
  at(g, x, 0, z, ry); scene.add(g); return g; }
export function pickup(scene, x, z, ry = 0, col = '#5E7A8A', o = {}) { const g = car(scene, 0, 0, 0, col, { rust: o.rust }); scene.remove(g);
  // turn rear of the car into a cargo bed
  g.add(at(mesh(B(1.7, 0.5, 1.75), '#2F3133'), -1.25, 1.05, 0)); [-1, 1].forEach(sd => g.add(at(mesh(B(1.7, 0.45, 0.08), col, { m: 0.25, r: 0.55 }), -1.25, 1.1, sd * 0.88)));
  if (o.ram) g.add(at(mesh(B(0.18, 0.5, 1.9), '#3E4245', { m: 0.6 }), 2.25, 0.6, 0)); if (o.rack) { g.add(at(mesh(B(1.1, 0.06, 1.5), '#3E4245', { m: 0.5 }), -0.3, 1.66, 0)); }
  if (o.armor) [-1, 1].forEach(sd => g.add(at(mesh(B(1.2, 0.4, 0.05), '#7D7F7A', { m: 0.5 }), 0.5, 0.7, sd * 0.95)));
  if (o.load) { crate(g, -1.6, -0.35, 1.3, 0.6); crate(g, -1.0, 0.3, 1.3, 0.55); barrel(g, -1.0, -0.4, '#8C3A2E', 1.3); }
  g.position.set(x, o.y || 0, z); g.rotation.y = ry; scene.add(g); return g; }
// crops (growth stage 0..3)
export function crop(scene, x, z, type = 'lettuce', stage = 3) {
  const g = new THREE.Group(), s = 0.35 + stage * 0.22;
  if (stage === 0) g.add(at(mesh(B(0.12, 0.05, 0.12), '#7FA84E'), 0, 0.05, 0));
  else if (type === 'lettuce' || type === 'cabbage') g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.22 * s, 0), 0.03), type === 'cabbage' ? '#9DBF7A' : '#86B35A'), 0, 0.15 * s, 0));
  else if (type === 'corn') { g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.8 * s, 5), '#7FA04A'), 0, 0.9 * s, 0)); for (let i = 0; i < 3; i++) g.add(at(mesh(B(0.5 * s, 0.03, 0.1), '#8DB05A'), 0.18 * s, (0.5 + i * 0.4) * s, 0, i * 2.1, 0, -0.5)); if (stage === 3) g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.25, 6), '#E2C25A'), 0.07, 1.1, 0, 0, 0, -0.3)); }
  else if (type === 'pumpkin') { g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.28, 0), 0.03), '#6E9A45'), 0, 0.12, 0.2)); if (stage >= 2) g.add(at(mesh(new THREE.SphereGeometry(0.22 * s, 8, 6).scale(1, 0.75, 1), stage === 3 ? '#E07B26' : '#B5A64A'), 0.15, 0.15 * s, -0.1)); }
  else if (type === 'sunflower') { g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.04, 2 * s, 5), '#6E9A45'), 0, s, 0)); if (stage >= 2) { g.add(at(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), stage === 3 ? '#F2C230' : '#9DBF7A'), 0.05, 2 * s, 0.05, 0, 1.1)); g.add(at(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8), '#5A3E22'), 0.08, 2 * s, 0.08, 0, 1.1)); } }
  else if (type === 'wheat') for (let i = 0; i < 5; i++) g.add(at(mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.9 * s, 4), stage === 3 ? '#D8BA62' : '#9DB25A'), rr(-0.15, 0.15), 0.45 * s, rr(-0.15, 0.15), 0, rr(-0.15, 0.15), rr(-0.15, 0.15)));
  else if (type === 'potato') g.add(at(mesh(jitter(new THREE.IcosahedronGeometry(0.2 * s, 0), 0.03), '#5F8A3E'), 0, 0.15 * s, 0));
  at(g, x, 0, z, rr(0, 6)); g.traverse(m => { if (m.isMesh) m.castShadow = true; }); scene.add(g); return g; }
export function field(scene, x, z, w, d, type, stage = 3, spacing = 0.7, soil = '#5E4B36') {
  slab(scene, x, z, w, d, soil, 0.04); for (let a = -w / 2 + spacing / 2; a < w / 2; a += spacing) slab(scene, x + a, z, 0.22, d - 0.2, '#4A3A2A', 0.06);
  for (let a = -w / 2 + spacing / 2; a < w / 2; a += spacing) for (let b = -d / 2 + spacing / 2; b < d / 2; b += spacing) crop(scene, x + a, z + b, type, typeof stage === 'function' ? stage(a, b) : stage); }
export function scarecrow(scene, x, z) { const g = new THREE.Group(); g.add(at(mesh(B(0.1, 2.2, 0.1), P.woodD), 0, 1.1, 0)); g.add(at(mesh(B(1.4, 0.08, 0.08), P.woodD), 0, 1.7, 0)); g.add(at(mesh(RB(0.5, 0.6, 0.25, 0.05), '#8C5A3C'), 0, 1.5, 0)); g.add(at(mesh(RB(0.25, 0.25, 0.25, 0.05), '#D9C27A'), 0, 2.05, 0)); g.add(at(mesh(new THREE.ConeGeometry(0.3, 0.3, 8), '#6E5A3A'), 0, 2.3, 0)); at(g, x, 0, z, 0.5); scene.add(g); return g; }
export function sprinkler(scene, x, z) { const g = new THREE.Group(); g.add(at(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), '#7E8286', { m: 0.5 }), 0, 0.4, 0)); g.add(at(mesh(new THREE.CylinderGeometry(0.1, 0.06, 0.1, 6), '#3F5E77'), 0, 0.82, 0));
  const spray = new THREE.Mesh(new THREE.ConeGeometry(1.6, 0.9, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#DDEFF7', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })); spray.position.y = 0.5; spray.rotation.x = Math.PI; g.add(spray); at(g, x, 0, z); scene.add(g); return g; }
export function fishingLine(scene, from, to, bobber = true) { const mid = from.clone().lerp(to, 0.5); mid.y -= 0.6; scene.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 20, 0.008, 3), '#EDEDED', { cast: false }));
  if (bobber) { const b = new THREE.Group(); b.add(at(mesh(new THREE.SphereGeometry(0.09, 8, 6), '#D9534F'), 0, 0.03, 0)); b.add(at(mesh(new THREE.SphereGeometry(0.07, 8, 6), '#F4F1EA'), 0, 0.11, 0)); b.position.copy(to); scene.add(b); ring(scene, to.x, to.z, 0.6, '#FFFFFF', 0.6, false, 0).position.y = to.y + 0.02; ring(scene, to.x, to.z, 1.0, '#FFFFFF', 0.3, false, 0).position.y = to.y + 0.02; } }
export function fishTrap(scene, x, z, y = -0.2) { const g = new THREE.Group(); g.add(at(mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 8, 1, true).rotateZ(Math.PI / 2), '#6E5A3A', { ds: true, r: 1 }), 0, 0, 0)); g.add(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 5), P.woodD), 0.5, 0.4, 0)); at(g, x, y, z); scene.add(g); return g; }
export function substation(scene, x, z, on = true) { const g = new THREE.Group(); slab(g, 0, 0, 7, 5, '#8E8B84', 0.05);
  [[-1.8, 0], [0, 0], [1.8, 0]].forEach(([a, b]) => { g.add(at(mesh(B(1.2, 1.6, 1.2), '#9AA0A6', { m: 0.4, r: 0.5 }), a, 0.85, b)); g.add(at(mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6), '#A9B4AE'), a, 2.1, b)); g.add(at(mesh(B(0.3, 0.12, 0.05), on ? '#9BE07A' : '#555', { e: on ? '#6FD04A' : '#000', ei: 2 }), a, 1.2, b + 0.62)); });
  for (let i = -3.5; i <= 3.5; i += 1) [-2.5, 2.5].forEach(pz => g.add(at(mesh(B(0.06, 1.8, 0.06), '#7E8286', { m: 0.5 }), i, 0.9, pz))); [-2.5, 2.5].forEach(pz => g.add(at(mesh(B(7, 1.6, 0.02), '#9AA0A6', { t: true, op: 0.3 }), 0, 0.9, pz)));
  at(g, x, 0, z); scene.add(g); return g; }

// ---------- v6: detailed, non-boxy Rook (organic low-poly, smooth-shaded) ----------
export function rook2(scene, x, z, o = {}) {
  const M = (c, r = 0.85, extra = {}) => mat(c, { flat: false, r, ...extra });
  const C = { skin: '#D9A882', skinD: '#C48F6B', jacket: '#66713F', jacketD: '#525C33', jacketL: '#7A8650', pants: '#4A5263', pantsD: '#3C4352', boot: '#4A372A', sole: '#262220', glove: '#5E4430', scarf: '#E8761C', scarfD: '#C9621A', cap: '#5E7F48', capD: '#4C6A3A', pack: '#7A5636', packD: '#5E412A', strap: '#3B3127', hair: '#3B2A1E', metal: '#6E767C', belt: '#2F2A24', brass: '#B8954A' };
  const g = new THREE.Group(); g.userData.char = 'rook';
  const add = (par, geo, col, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, r, ex) => { const m = mesh(geo, typeof col === 'string' ? M(col, r, ex) : col); m.position.set(px, py, pz); m.rotation.set(rx, ry, rz); par.add(m); return m; };
  const J = (par, px, py, pz, rx = 0, ry = 0, rz = 0) => { const j = new THREE.Group(); j.position.set(px, py, pz); j.rotation.set(rx, ry, rz); par.add(j); return j; };
  const limb = (r1, r2, len) => new THREE.CylinderGeometry(r1, r2, len, 14, 3).translate(0, -len / 2, 0);
  const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const sph = (r, ws = 16, hs = 12) => new THREE.SphereGeometry(r, ws, hs);
  const pose = { lArm: [-0.15, 0, 0.12], lFore: [-0.35, 0, 0], rArm: [0.12, 0, -0.08], rFore: [-0.2, 0, 0], lLeg: [0.12, 0, 0], rLeg: [-0.12, 0, 0], lKnee: [0.08, 0, 0], rKnee: [0.18, 0, 0], head: [0.05, -0.2, 0], ...(o.pose || {}) };
  const root = J(g, 0, 0, 0);
  // ---- legs + boots
  [[-1, 'lLeg', 'lKnee'], [1, 'rLeg', 'rKnee']].forEach(([sd, hipK, kneeK]) => {
    const hip = J(root, 0.088 * sd, 0.9, 0, ...pose[hipK]);
    add(hip, sph(0.092), C.pants, 0, -0.02, 0);
    add(hip, limb(0.09, 0.068, 0.43), C.pants, 0, 0, 0);
    add(hip, new THREE.CapsuleGeometry(0.035, 0.08, 4, 10), C.pantsD, 0.06 * sd, -0.2, 0.01, 0, 0, 0);            // cargo pocket
    const knee = J(hip, 0, -0.43, 0, ...pose[kneeK]);
    add(knee, sph(0.07, 14, 10).scale(1, 1, 1.05), C.pantsD, 0, 0, 0.012);                                       // knee patch
    add(knee, limb(0.066, 0.052, 0.4), C.pants, 0, 0, 0);
    const ank = J(knee, 0, -0.4, 0, -pose[kneeK][0] - pose[hipK][0], 0, 0);
    add(ank, limb(0.06, 0.062, 0.12).translate(0, 0.1, 0), C.boot, 0, 0, 0, 0, 0, 0, 0.7);                       // boot shaft
    add(ank, new THREE.CapsuleGeometry(0.055, 0.15, 6, 12).rotateX(Math.PI / 2).scale(1.05, 0.85, 1), C.boot, 0, -0.035, 0.05, 0, 0, 0, 0.7);
    add(ank, RB(0.12, 0.03, 0.27, 0.012, 2), C.sole, 0, -0.08, 0.05, 0, 0, 0, 0.9);
    add(ank, new THREE.TorusGeometry(0.062, 0.008, 6, 16).rotateX(Math.PI / 2), C.sole, 0, 0.075, 0);           // boot cuff
  });
  // ---- hips, torso (lathe, flattened front-to-back)
  add(root, lathe([[0, 0.84], [0.15, 0.85], [0.165, 0.92], [0.16, 0.99], [0.0, 1.0]]).scale(1, 1, 0.74), C.pants, 0, 0, 0);
  const torso = J(root, 0, 0, 0, 0.04, 0, 0);
  add(torso, lathe([[0, 0.86], [0.175, 0.87], [0.18, 0.95], [0.168, 1.05], [0.178, 1.18], [0.198, 1.3], [0.2, 1.38], [0.18, 1.45], [0.11, 1.5], [0.05, 1.52]], 24).scale(1.05, 1, 0.68), C.jacket, 0, 0, 0);
  add(torso, new THREE.TorusGeometry(0.162, 0.018, 8, 28).rotateX(Math.PI / 2).scale(1.04, 1, 0.76), C.belt, 0, 0.935, 0, 0, 0, 0, 0.6);     // belt
  add(torso, RB(0.05, 0.04, 0.02, 0.006), C.brass, 0, 0.935, 0.122, 0, 0, 0, 0.35, { m: 0.8 });
  add(torso, new THREE.TorusGeometry(0.183, 0.014, 8, 28).rotateX(Math.PI / 2).scale(1.04, 1, 0.7), C.jacketD, 0, 0.88, 0);                // jacket hem
  add(torso, RB(0.008, 0.5, 0.01, 0.003), C.jacketD, 0.005, 1.15, 0.132, 0.05, 0, 0);                                                     // zipper placket
  [-1, 1].forEach(sd => {
    add(torso, RB(0.085, 0.09, 0.025, 0.012, 2), C.jacketD, 0.075 * sd, 1.27, 0.128, -0.12, 0, 0);                                          // chest pockets
    add(torso, RB(0.09, 0.025, 0.03, 0.01, 2), C.jacketL, 0.075 * sd, 1.315, 0.132, -0.12, 0, 0);                                         // pocket flaps
    add(torso, RB(0.11, 0.1, 0.03, 0.014, 2), C.jacketD, 0.085 * sd, 1.0, 0.122, 0.05, 0, 0);                                              // hip pockets
    add(torso, RB(0.06, 0.07, 0.05, 0.012), '#5A4A38', 0.15 * sd, 0.9, 0.06, 0, 0.3 * sd, 0, 0.8);                                         // belt pouches
  });
  // ---- backpack + straps + bedroll
  add(torso, RB(0.3, 0.4, 0.15, 0.05, 3), C.pack, 0, 1.2, -0.19, 0, 0, 0, 0.9);
  add(torso, RB(0.22, 0.16, 0.07, 0.03, 3), C.packD, 0, 1.1, -0.28, 0, 0, 0, 0.9);
  add(torso, new THREE.CylinderGeometry(0.06, 0.06, 0.36, 14).rotateZ(Math.PI / 2), '#6B6B4E', 0, 1.43, -0.2);
  [-1, 1].forEach(sd => { add(torso, new THREE.TorusGeometry(0.055, 0.01, 6, 12).rotateY(Math.PI / 2), C.strap, 0.13 * sd, 1.43, -0.2);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.1 * sd, 1.32, -0.13), new THREE.Vector3(0.1 * sd, 1.47, -0.06), new THREE.Vector3(0.1 * sd, 1.45, 0.09), new THREE.Vector3(0.11 * sd, 1.28, 0.14), new THREE.Vector3(0.12 * sd, 1.1, 0.13)]);
    add(torso, new THREE.TubeGeometry(curve, 20, 0.014, 6).scale(1, 1, 1), C.strap, 0, 0, 0, 0, 0, 0, 0.7); });
  // ---- scarf + collar + neck
  add(torso, new THREE.TorusGeometry(0.075, 0.035, 10, 20).rotateX(Math.PI / 2 - 0.15), C.scarf, 0, 1.5, 0.01, 0, 0, 0, 0.95);
  add(torso, new THREE.CapsuleGeometry(0.03, 0.16, 4, 10).scale(1.3, 1, 0.5), C.scarfD, -0.05, 1.38, 0.12, -0.15, 0, 0.18, 0.95);
  add(torso, new THREE.TorusGeometry(0.085, 0.022, 8, 20, Math.PI * 1.4).rotateX(Math.PI / 2).rotateY(Math.PI * 0.8), C.jacketL, 0, 1.49, 0);
  add(torso, limb(0.048, 0.055, 0.09).translate(0, 0.09, 0), C.skin, 0, 1.5, 0, 0, 0, 0, 0.6);
  // ---- head
  const head = J(torso, 0, 1.635, 0.005, ...pose.head); head.scale.setScalar(1.12); head.position.y = 1.65;
  const hg = new THREE.SphereGeometry(1, 28, 22), hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) { let vx = hp.getX(i), vy = hp.getY(i), vz = hp.getZ(i);
    if (vy < 0) { const t = Math.pow(-vy, 1.4); vx *= 1 - 0.32 * t; vz *= 1 - 0.12 * t; }                    // jaw taper
    if (vz > 0.3 && vy < 0.35 && vy > -0.45) vz += 0.06 * (1 - Math.abs(vy) * 1.5);                         // face plane
    if (vz < -0.2) vz *= 1.05;                                                                                  // back of skull
    hp.setXYZ(i, vx * 0.1, vy * 0.128, vz * 0.112); }
  hg.computeVertexNormals(); add(head, hg, C.skin, 0, 0, 0, 0, 0, 0, 0.62);
  add(head, sph(0.03, 12, 8).scale(1.6, 0.9, 0.9), C.skinD, 0, -0.085, 0.065, 0, 0, 0, 0.8);                                                // chin/stubble shade
  add(head, new THREE.ConeGeometry(0.017, 0.045, 8).rotateX(Math.PI / 2 + 0.25), C.skin, 0, -0.012, 0.125, 0, 0, 0, 0.6);                 // nose
  add(head, sph(0.017, 10, 8), C.skin, 0, -0.03, 0.118, 0, 0, 0, 0.6);
  [-1, 1].forEach(sd => {
    add(head, sph(0.019, 12, 10).scale(1, 0.72, 0.6), '#F1ECE2', 0.039 * sd, 0.012, 0.098, 0, 0, 0, 0.3);                                      // eye white
    add(head, sph(0.011, 10, 8), '#2E221A', 0.039 * sd, 0.012, 0.107, 0, 0, 0, 0.2);                                                       // iris
    add(head, RB(0.034, 0.008, 0.012, 0.004), C.hair, 0.04 * sd, 0.038, 0.105, 0, 0, -0.12 * sd, 0.8);                                    // brow
    add(head, sph(0.03, 10, 8).scale(0.45, 1, 0.75), C.skinD, 0.1 * sd, 0.0, 0.0, 0, 0, 0, 0.6);                                             // ears
  });
  add(head, RB(0.04, 0.006, 0.01, 0.003), '#8A5A48', 0, -0.058, 0.108, 0, 0, 0, 0.6);                                                        // mouth
  add(head, new THREE.SphereGeometry(1, 20, 12, Math.PI * 1.05, Math.PI * 0.9, Math.PI * 0.28, Math.PI * 0.36).scale(0.106, 0.13, 0.122), C.hair, 0, 0.0, -0.004, 0, 0, 0, 0.9); // hair at nape/sides
  // cap
  add(head, new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.114, 0.1, 0.125), C.cap, 0, 0.04, -0.004, -0.06, 0, 0, 0.9);
  add(head, new THREE.CylinderGeometry(0.113, 0.113, 0.025, 22, 1, true).scale(1, 1, 1.09), C.capD, 0, 0.045, -0.004, -0.06, 0, 0, 0.9, { ds: true });
  add(head, new THREE.CylinderGeometry(0.1, 0.1, 0.014, 20, 1, false, -Math.PI / 2, Math.PI).scale(1.08, 1, 1.0), C.capD, 0, 0.05, 0.095, 0.28, 0, 0, 0.9);
  add(head, sph(0.012, 8, 6), C.capD, 0, 0.142, -0.012);
  // ---- arms (shoulder > elbow > glove)
  [[-1, 'lArm', 'lFore'], [1, 'rArm', 'rFore']].forEach(([sd, aK, fK]) => {
    const sh = J(torso, 0.205 * sd, 1.41, -0.005, ...pose[aK]); sh.rotation.z += 0.12 * sd;
    add(sh, sph(0.068, 14, 10), C.jacket, 0, 0, 0);
    add(sh, limb(0.064, 0.054, 0.29), C.jacket, 0, 0, 0);
    const el = J(sh, 0, -0.29, 0, ...pose[fK]);
    add(el, sph(0.054, 12, 10), C.jacketD, 0, 0, 0);
    add(el, limb(0.053, 0.045, 0.24), C.jacket, 0, 0, 0);
    add(el, new THREE.TorusGeometry(0.046, 0.012, 6, 14).rotateX(Math.PI / 2), C.jacketD, 0, -0.22, 0);                                     // cuff
    const hand = J(el, 0, -0.27, 0.0);
    add(hand, RB(0.06, 0.09, 0.04, 0.018, 3), C.glove, 0, -0.02, 0.01, 0, 0, 0, 0.75);
    add(hand, new THREE.CapsuleGeometry(0.014, 0.035, 4, 8), C.glove, -0.03 * sd, -0.005, 0.03, 0.5, 0, 0.5 * sd, 0.75);
    if (sd === 1 && o.crowbar !== false) { const cb = J(hand, 0, -0.03, 0.02, Math.PI / 2 - 0.35, 0, 0);
      add(cb, new THREE.CylinderGeometry(0.012, 0.012, 0.85, 10).translate(0, 0.32, 0), C.metal, 0, 0, 0, 0, 0, 0, 0.35, { m: 0.8 });
      add(cb, new THREE.TorusGeometry(0.04, 0.012, 8, 12, Math.PI * 0.9), C.metal, 0, 0.74, 0.04, 0, Math.PI / 2, 0, 0.35, { m: 0.8 });
      add(cb, new THREE.CylinderGeometry(0.014, 0.01, 0.08, 8).rotateX(-0.8), C.metal, 0, -0.1, 0.03, 0, 0, 0, 0.35, { m: 0.8 }); }
  });
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  g.position.set(x, o.y || 0, z); g.rotation.y = o.ry || 0; g.scale.setScalar(o.scale || 1); scene.add(g); return g;
}
export { THREE };
