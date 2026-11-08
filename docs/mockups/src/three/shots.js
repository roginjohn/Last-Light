// Last Light — render shots for the visual-target mockups. MOCKUP TOOLING ONLY.
import * as K from './kit.js';
import { THREE } from './kit.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as RL from './real.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ALPHA = /^(biome|portrait|boatp|base_dio|rook2:(front|three|side|back))/;
export const TIERS = {
  low: { pr: 0.6, shadows: false, grass: 0, ao: false, smap: 512, beams: false },
  medium: { pr: 0.85, shadows: true, grass: 0.45, ao: false, smap: 1024, beams: true },
  high: { pr: 1, shadows: true, grass: 1, ao: true, smap: 2048, beams: true },
};

function finish(renderer, scene, cam, w, h, T) {
  if (T.ao) {
    const comp = new EffectComposer(renderer); comp.setPixelRatio(T.pr); comp.setSize(w, h);
    comp.addPass(new RenderPass(scene, cam));
    const ao = new GTAOPass(scene, cam, w, h); ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1 }); ao.blendIntensity = 0.85; comp.addPass(ao);
    comp.addPass(new OutputPass()); comp.render(); comp.render();
  } else { renderer.render(scene, cam); renderer.render(scene, cam); }
}

// shared street layout (used by exploration HUD + quality-tier comparison)
function street(scene, T, o = {}) {
  K.reseed(11);
  K.terrain(scene, { size: 160, seg: 120, height: (x, z) => (Math.abs(z) < 5 ? 0 : (K.fbm(x * 0.06, z * 0.06) - 0.5) * 0.5) });
  K.road(scene, 0, 0, 90, 7, 'x'); K.road(scene, 16, 18, 30, 7, 'z', { curbs: true });
  K.slab(scene, -10, -5.2, 1.4, 4, K.P.concrete2, 0.06); K.slab(scene, 1.8, -5.2, 1.4, 4, K.P.concrete2, 0.06);
  K.house(scene, -11, -11.5, { w: 8, d: 6.5, wall: K.P.sidingA, porch: true, windows: ['clean', 'boarded', 'broken', 'clean'], doorX: 1 });
  K.house(scene, 1.5, -12, { w: 7.5, d: 6, wall: K.P.sidingD, roof: K.P.roofRust, ruined: true, windows: ['broken', 'boarded'], chimney: false });
  K.house(scene, -24, -11.5, { w: 7, d: 6, wall: K.P.sidingB, roof: K.P.roofGrey, windows: ['boarded', 'clean'] });
  K.shop(scene, 25, -10, { w: 11, d: 8, h: 4.2, wall: '#BDB3A2', awning: '#8C5A3C', ac: true });
  K.woodFence(scene, -11, -6.6, 8, 0, true); K.woodFence(scene, -24, -6.6, 6, 0); K.woodFence(scene, 2, -6.7, 6, 0, true);
  K.woodFence(scene, -6, 6.4, 14, 0, true);
  [[-30, -4.6], [-15, -4.6], [0, -4.6], [15, -4.6]].reduce((prev, [x, z]) => { const p = K.powerPole(scene, x, z, 0); if (prev) K.wires(scene, prev, p, 0.9); return p; }, null);
  K.car(scene, -3, -1.4, 0.06, '#8A4B3A', { trunkOpen: true });
  K.car(scene, 9.5, 1.7, Math.PI + 0.12, '#6F7F70', { flat: true });
  K.car(scene, 19, 9, Math.PI / 2 + 0.3, '#B9B4A6', { tilt: 0 });
  K.crate(scene, 8.5, -6.4, 0, 0.8, 0.2); K.crate(scene, 9.4, -6.2, 0, 0.8, -0.1); K.crate(scene, 8.9, -6.3, 0.64, 0.7, 0.4);
  K.barrel(scene, 10.6, -6.8, '#3F5E77'); K.barrel(scene, 11.3, -6.3, K.P.rust, 0, true); K.tire(scene, 7.4, -5.6); K.trash(scene, 21, -5.2, 4); K.trash(scene, -16, -4.8, 2);
  K.debris(scene, 4, -6, 6, 1.4); K.sandbags(scene, 13, 3.8, 2.4, 0.4);
  K.lampPost(scene, -8, 4.4, { ry: Math.PI / 2 }); K.lampPost(scene, 12, 4.4, { ry: Math.PI / 2 });
  [[-18, -20], [-6, -21], [6, -20], [-30, -19], [14, -19], [32, -20], [-12, 13], [2, 15], [-24, 10], [30, 6]].forEach(([x, z], i) => (i % 3 ? K.pine : K.broadleaf)(scene, x, z, 1.2 + (i % 4) * 0.12));
  [[-16, -8], [-5, -7.6], [6.4, -8.5], [-28, -7.5], [3, 9], [-14, 9.5]].forEach(([x, z]) => K.bush(scene, x, z, 1.1));
  K.rock(scene, -2, 10, 1.2); K.rock(scene, 24, 7, 0.9); K.deadTree(scene, 8, 12, 1.1);
  const footprints = [[-15.5, -15.5, -6.5, -7.5], [-2.5, -15.5, 5.5, -8.5], [-28, -15, -20, -8], [19, -14.5, 31, -5.5]];
  if (T.grass) K.grass(scene, [-45, -30, 45, 30], Math.round(9000 * T.grass), { avoid: (x, z) => Math.abs(z) < 5.2 || (x > 11.5 && x < 20.5 && z > 0) || footprints.some(([a, b, c, d]) => x > a && x < c && z > b && z < d) });
  if (o.fight) return {};
  const rook = K.human(scene, -6.0, -0.9, 'rook', { ry: Math.PI / 2, stride: 0.05 });
  K.ring(scene, -6.0, -0.9, 6.5, '#E8761C', 0.75, true, 0.05);
  const z1 = K.human(scene, 0.8, 2.0, 'walker', { ry: -Math.PI / 2 - 0.3 });
  const z2 = K.human(scene, 3.0, 3.4, 'walker', { ry: -Math.PI / 2 - 0.6 });
  K.human(scene, 4.2, 0.6, 'walker', { ry: -Math.PI / 2 });
  const z3 = K.human(scene, 7.2, -2.6, 'runner', { ry: -Math.PI / 2 + 0.2 });
  K.human(scene, -1.5, 7.6, 'walker', { ry: -2.6 });
  return { rook, z1, z3 };
}


// shared compound layout (build mode at dusk, night breach)
function compound(scene, T, o = {}) {
  K.reseed(5);
  const night = !!o.night;
  K.terrain(scene, { size: 170, seg: 130, height: (x, z) => (Math.abs(x) < 17 && Math.abs(z) < 15 ? 0 : (K.fbm(x * 0.05, z * 0.05) - 0.45) * 0.9) });
  // lake + dock (west)
  K.slab(scene, -31, 4, 16, 20, K.P.sand, 0.03, 0.2); K.slab(scene, -31.5, 4, 14, 18, K.P.water, 0.06, 0.2, { r: 0.15 });
  K.slab(scene, -23.5, 3.5, 5, 1.4, K.P.wood2, 0.25); 
  // gate road (south) & sand path
  K.road(scene, 0, 30, 34, 6, 'z', { lines: false, curbs: false });
  K.slab(scene, 0, 3, 2.4, 16, K.P.sand, 0.04); K.slab(scene, -3.5, -2.2, 5, 2.2, K.P.sand, 0.045);
  const gap = o.gapAt || (() => false);
  K.concreteWall(scene, 0, -11, 26, 'x'); K.concreteWall(scene, -13, 0, 22, 'z');
  K.concreteWall(scene, 13, 0, 22, 'z', { gapAt: gap, damaged: o.damaged });
  K.concreteWall(scene, -7.5, 11, 11, 'x'); K.concreteWall(scene, 7.5, 11, 11, 'x');
  // gate
  const gate = new THREE.Group(); [-1, 1].forEach(sd => { const leaf = K.mesh(new THREE.BoxGeometry(1.9, 2.0, 0.15), K.P.wood2); leaf.position.set(sd * 0.95, 1.05, 0); gate.add(leaf); [0.5, 1.5].forEach(y => { const b = K.mesh(new THREE.BoxGeometry(1.8, 0.14, 0.06), K.P.woodD); b.position.set(sd * 0.95, y, 0.1); gate.add(b); }); });
  gate.position.set(0, 0, 11); scene.add(gate);
  K.cabin(scene, -5.5, -5.5, { w: 7, d: 5.5, h: 2.9, lit: night, porch: true, doorX: 1.2 });
  K.greenhouse(scene, 5, -7.2, 5, 3.2, 2.2);
  K.generatorShed(scene, 9.5, -2.2, { ry: -Math.PI / 2 });
  K.waterTank(scene, -11.2, 1.6, 2);
  K.gardenBed(scene, -7, 4.2); K.gardenBed(scene, -7, 6.4);
  K.watchtower(scene, -10, 8.6, 0.95);
  K.crate(scene, 4.2, 2, 0, 0.8); K.crate(scene, 5.0, 2.3, 0, 0.8, 0.3); K.barrel(scene, 4.6, 3.4, '#3F5E77');
  K.sandbags(scene, 0, 13.2, 3.2);
  const corners = [[-12.4, -10.4], [12.4, -10.4], [-12.4, 10.4], [12.4, 10.4]];
  // trees around
  for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + Math.sin(i) * 0.3, r = 22 + (i % 5) * 3.2; const x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r; if (x < -22 && Math.abs(z - 4) < 11) continue; if (Math.abs(x) < 4 && z > 0) continue; (i % 4 ? K.pine : K.broadleaf)(scene, x, z, 1.15 + (i % 3) * 0.15); }
  if (T.grass) K.grass(scene, [-60, -45, 60, 45], Math.round(12000 * T.grass), { avoid: (x, z) => (Math.abs(x) < 13.3 && Math.abs(z) < 11.3 && !(x < -9 && z > 7)) || (Math.abs(x) < 3.2 && z > 11) || (x < -23 && x > -39 && z > -6 && z < 14) });
  K.rock(scene, -18, -14, 1.3); K.rock(scene, 18, 15, 1); K.bush(scene, -16, 12, 1.2); K.bush(scene, 17, -13, 1.1);
  return { corners };
}

const SHOTS = {
  // ---- 06: daytime exploration (hero gameplay frame) ----

  // ---- 07: build mode at dusk ----
  compound_dusk(scene, w, h, T) {
    const { corners } = compound(scene, T, { gapAt: i => i === 6 || i === 7, damaged: i => i === 8 });
    K.lighting(scene, 'dusk', { target: V(0, 0, 0), shadow: 40, smap: T.smap, ff: 190 });
    corners.forEach(([x, z]) => K.floodlight(scene, x, z, V(x * 0.3, 0, z * 0.3), { on: false }));
    // build grid over the yard
    const pts = []; for (let i = -12; i <= 12; i += 1) { pts.push(i, 0.09, -10.5, i, 0.09, 10.5); } for (let j = -10; j <= 10; j += 1) { pts.push(-12.5, 0.09, j, 12.5, 0.09, j); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.22 })));
    // ghost wall segments (valid placement)
    const ghost = new THREE.MeshStandardMaterial({ color: '#A6E0FF', transparent: true, opacity: 0.62, emissive: '#3FA6E8', emissiveIntensity: 1.3, depthWrite: false });
    K.ring(scene, 13, 3.3, 3.2, '#5BB8F0', 0.9, true, 0.18);
    [[13, 2.2], [13, 4.4]].forEach(([x, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 2.15), ghost); m.position.set(x, 1.1, z); scene.add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: '#2E8FD0' })); e.position.copy(m.position); scene.add(e); });
    // power cables generator -> floodlights (orange) + planned cable (dashed)
    const gen = V(9.5, 0.15, -2.2);
    corners.forEach(([x, z], i) => { const mid = gen.clone().lerp(V(x, 0.15, z), 0.5); mid.y = 0.12; const c = new THREE.QuadraticBezierCurve3(gen, mid.add(V(0, 0, 0)), V(x, 0.15, z)); scene.add(K.mesh(new THREE.TubeGeometry(c, 24, 0.05, 4), '#E8761C', { cast: false, e: '#7A3A08' })); });
    corners.forEach(([x, z]) => K.ring(scene, x * 0.62, z * 0.62, 7.2, '#F2C14E', 0.55, true, 0.06));
    K.ring(scene, 13, 3.3, 1.6, '#D9534F', 0.0, false, 0.0);
    K.human(scene, 15.2, 3.2, 'rook', { ry: -Math.PI / 2, swing: false, stride: 0.05 });
    K.crate(scene, 15.6, 5.2, 0, 0.8, 0.4); K.debris(scene, 15.2, 1, 4, 0.8);
    K.human(scene, 26, 6, 'walker', { ry: -Math.PI / 2 }); K.human(scene, 28.5, 3.5, 'walker', { ry: -Math.PI / 2 - 0.3 }); K.human(scene, 29, 9, 'runner', { ry: -Math.PI / 2 + 0.3 });
    const cam = K.isoCamera(w, h, V(4, 0, 3.5), 56, 26, 52, 45);
    return { cam, anchors: { ghost: V(13, 2.6, 3.3), gap: V(13, 0, 6.8), rook: V(15.2, 2.2, 3.2), gen: V(9.5, 2, -2.2) } };
  },
  // ---- 14 & 12: night breach defense ----
  breach_night(scene, w, h, T) {
    const { corners } = compound(scene, T, { night: true, gapAt: i => i === 7, damaged: i => i === 6 || i === 8 });
    K.lighting(scene, 'night', { target: V(12, 0, 3), shadow: 26, smap: T.smap });
    corners.forEach(([x, z], i) => K.floodlight(scene, x, z, i === 3 ? V(14, 0, 4) : V(x * 0.5, 0, z * 0.5), { on: true, shadow: i === 3 && T.shadows, i: i === 3 ? 260 : 160, beam: T.beams ? 0.06 : 0, cone: T.beams }));
    K.floodlight(scene, 9.3, -6, V(15, 0, 3), { on: true, h: 5.5, i: 160, beam: T.beams ? 0.05 : 0, cone: T.beams });
    K.lampPost(scene, 6, 9.4, { on: true, ry: 0 });
    K.debris(scene, 13.6, 4.6, 9, 1.4); K.rock(scene, 14.3, 3.2, 0.7, '#B6AFA1'); K.rock(scene, 12.4, 5.6, 0.5, '#B6AFA1');
    K.barricade(scene, 11.2, 7.8, 2, Math.PI / 2 + 0.2);
    K.human(scene, 11.4, 4.4, 'rook', { ry: Math.PI / 2, swing: true });
    const hz = [[14.4, 4.8, 'walker'], [15.3, 3.4, 'runner'], [16.6, 5.6, 'walker'], [17.2, 3.9, 'walker'], [18.2, 6.9, 'walker'], [18.6, 2.4, 'walker'], [19.8, 5, 'walker'], [16.4, 8.3, 'walker'], [20.5, 7.4, 'walker'], [21.2, 3.1, 'runner'], [17.6, 0.6, 'walker'], [22.6, 5.4, 'walker'], [15.4, -1.4, 'walker']];
    hz.forEach(([x, z, k]) => K.human(scene, x, z, k, { ry: -Math.PI / 2 + (Math.random() - 0.5) * 0.5 }));
    K.human(scene, 19.6, 9.6, 'brute', { ry: -Math.PI / 2 - 0.5 });
    K.human(scene, 14.6, 12.6, 'walker', { ry: -2.4 }); K.human(scene, 2.5, 14.8, 'walker', { ry: Math.PI }); K.human(scene, -1.8, 15.6, 'walker', { ry: Math.PI });
    const cam = K.isoCamera(w, h, V(13, 0, 4.2), 31, 28, 50, 45);
    return { cam, anchors: { rook: V(11.4, 2.4, 4.4), hit: V(14.2, 2.1, 4.8), gap: V(13, 2.6, 4.2), brute: V(19.6, 3.3, 9.6) } };
  },
  // ---- 13: hero / visual target ----
  hero_rook(scene, w, h, T) {
    K.reseed(3);
    K.terrain(scene, { size: 60, seg: 60, height: (x, z) => (K.fbm(x * 0.1, z * 0.1) - 0.5) * 0.25 });
    K.slab(scene, 0.6, 0.6, 2.6, 7, K.P.sand, 0.04, 0.6);
    K.human(scene, 0, 0, 'rook', { ry: Math.PI / 4 - 0.15, stride: 0.12, phase: 1.2 });
    K.crate(scene, -2.2, 0.6, 0, 0.8, 0.4); K.crate(scene, -2.05, 0.7, 0.64, 0.7, 0.1); K.barrel(scene, -2.6, -0.6, '#3F5E77');
    K.lampPost(scene, 2.6, -2.4, { h: 3.6, ry: Math.PI * 0.75 }); K.woodFence(scene, -2.5, -4.2, 7, 0.1, true);
    K.pine(scene, -6, -7, 1.3); K.pine(scene, 5, -7.5, 1.5); K.broadleaf(scene, -6.5, 1.5, 1.2); K.rock(scene, 2.4, 1.6, 0.8); K.bush(scene, -3.2, 2.8, 0.9);
    if (T.grass) K.grass(scene, [-12, -12, 12, 12], Math.round(2200 * T.grass), { s: 0.5, avoid: (x, z) => Math.abs((x - z) / 1.414 - 0) < 1.6 && Math.abs(x + z) < 9 || Math.hypot(x, z) < 1.2 });
    K.lighting(scene, 'golden', { target: V(0, 0, 0), shadow: 9, smap: 2048, fn: 14, ff: 40 });
    const cam = K.isoCamera(w, h, V(-0.3, 0.95, 0.1), 7.5, 32, 22, 45);
    return { cam };
  },

  // ---- 15: same street, per quality tier (tier comes from the shot list) ----
  street_tier(scene, w, h, T) { return SHOTS.street_day(scene, w, h, T); },
  // ---- 09: biome map tiles (diorama tile = map-card art) ----
  biome(scene, w, h, T, kind) {
    K.reseed(21); const S = 22, half = S / 2;
    const autumn = kind === 'autumn'; if (autumn) kind = 'pine';
    const top = { pine: autumn ? (x, z) => (K.fbm(x * 0.2, z * 0.2) > 0.5 ? '#A99A5C' : '#9C8F55') : null, city: () => '#8E8C86', snow: () => '#E9EDF0', swamp: (x, z) => (K.fbm(x * 0.2, z * 0.2) > 0.5 ? '#6D7F4C' : '#5F7044'), desert: (x, z) => (K.fbm(x * 0.15, z * 0.15) > 0.55 ? '#CDAF7C' : '#D9BE8C') }[kind];
    K.terrain(scene, { size: S, seg: 22, color: top || undefined, height: (x, z) => (kind === 'snow' ? (K.fbm(x * 0.2, z * 0.2) - 0.5) * 0.6 : (K.fbm(x * 0.2, z * 0.2) - 0.5) * 0.25) });
    const side = { snow: ['#9A938B', '#7E776F'], desert: ['#B98A5C', '#9C7048'], city: ['#8A857B', '#6E6A62'] }[kind] || ['#8A6A47', '#6E5238'];
    const base = new THREE.Mesh(new THREE.BoxGeometry(S, 3, S), [K.mat(side[1]), K.mat(side[1]), K.mat(side[0]), K.mat(side[0]), K.mat(side[0]), K.mat(side[1])]); base.position.y = -1.62; base.receiveShadow = true; scene.add(base);
    if (kind === 'pine') {
      K.cabin(scene, -3, -3, { w: 5.5, d: 4.5, h: 2.6 }); K.concreteWall(scene, -3, -7.2, 10, 'x', { h: 1.6 }); K.concreteWall(scene, -8, -2.5, 9.4, 'z', { h: 1.6 }); K.watchtower(scene, 4, -5, 0.7);
      K.gardenBed(scene, -3, 3); K.slab(scene, 5.5, 5, 6, 6, '#C8B276', 0.04);
      [[8, -8], [9, 2], [-9, 8], [-6, 9.4], [2, 9], [9.5, 9]].forEach(([x, z], i) => (i % 2 ? K.broadleaf : K.pine)(scene, x, z, 0.95, autumn && i % 2 ? { cols: ['#C8742E', '#B5562A', '#D49A3A', '#9E4A28'] } : {}));
      K.human(scene, 1.5, 2.5, 'rook', { ry: Math.PI / 4 }); K.human(scene, 7, 3.5, 'brute', { ry: -2.2 });
      if (T.grass) K.grass(scene, [-half, -half, half, half], 900, { s: 0.8, color: autumn ? ['#B2A266', '#A3955C', '#C2AE6E', '#8F8A55'] : undefined, avoid: (x, z) => x < 2 && x > -8 && z < 2 && z > -7.5 });
    }
    if (kind === 'city') {
      K.road(scene, 0, 2, S, 5, 'x', { curbs: true }); K.road(scene, 2, 0, S, 5, 'z', { lines: false, curbs: false });
      K.shop(scene, -5.5, -5.5, { w: 8, d: 7, h: 9, floors: 3, wall: '#A9B4BA', ac: true, sign: false });
      K.shop(scene, 7.5, -6, { w: 6, d: 6, h: 6, floors: 2, wall: '#C7BBA6', awning: '#7E4E34' });
      K.shop(scene, -6, 8, { w: 7, d: 5, h: 3.6, wall: '#B98F6B' });
      K.car(scene, -2, 1.2, 0.1, '#8A4B3A'); K.car(scene, 2.6, 6.5, Math.PI / 2 + 0.2, '#6F7F70'); K.barrel(scene, 5, 5.2); K.trash(scene, 6, 4.8, 3);
      [[0, 0.5, 'walker'], [-4, 3, 'runner'], [5.5, 1.5, 'walker'], [1.2, 8, 'walker']].forEach(([x, z, k]) => K.human(scene, x, z, k, { ry: Math.random() * 6 }));
    }
    if (kind === 'snow') {
      K.cabin(scene, -2, -3, { w: 5.5, d: 4.5, h: 2.6, roof: '#EEF1F3', lit: true, lightsOn: false, wall: '#8E6B4F' });
      K.slab(scene, 4.5, 4.5, 8, 6, K.P.ice, 0.05, 0.3, { r: 0.2 });
      [[-8, -8], [-9, 1], [-7, 8], [6, -8], [9, -2], [0, 9]].forEach(([x, z]) => K.pine(scene, x, z, 1.0, { snow: true }));
      K.rock(scene, 7, 8, 1.2, '#DADFE3'); K.human(scene, 1, 3.5, 'rook', { ry: Math.PI / 4 }); K.human(scene, 5.5, 2, 'walker', { ry: -2.4, shirt: '#7F95A6' });
    }
    if (kind === 'swamp') {
      K.slab(scene, 2, 3, 15, 13, '#5D7468', 0.04, 0.3, { r: 0.2 });
      const st = new THREE.Group(); [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.2], [1.4, 1.2]].forEach(([a, b]) => { const m = K.mesh(new THREE.BoxGeometry(0.2, 2.2, 0.2), K.P.woodD); m.position.set(a, 1.1, b); st.add(m); });
      st.position.set(3, 0, 3); scene.add(st); K.slab(scene, 3, 3, 3.6, 3.2, K.P.wood2, 2.1); K.house(scene, 3, 3, { w: 3, d: 2.6, h: 1.8, wall: '#8C8270', roof: '#6E6A5E', chimney: false }).position.y = 2.1;
      K.slab(scene, -1.5, 3.2, 4, 0.8, K.P.wood2, 0.3); [[-8, -7], [-6, 7], [8, -7], [-9, 0]].forEach(([x, z]) => K.deadTree(scene, x, z, 1.2)); [[-6, -2], [8, 8]].forEach(([x, z]) => K.bush(scene, x, z, 1.2, ['#5F7A45', '#6B8450']));
      K.human(scene, -5, 4, 'bloater', { ry: 0.8 });
    }
    if (kind === 'desert') {
      const mesa = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 4, 7), K.mat('#B97E4E')); mesa.position.set(-6, 2, -6); mesa.castShadow = true; scene.add(mesa);
      K.road(scene, 2, 5, S, 4.5, 'x', { curbs: false }); K.shop(scene, 5, -4, { w: 6, d: 4.5, h: 3, wall: '#E2D6C0', sign: false }); 
      const can = K.mesh(new THREE.BoxGeometry(5, 0.3, 3.4), K.P.orange); can.position.set(5, 3.2, 0.9); scene.add(can); [[3, 0], [7, 2]].forEach(([x, z]) => { const p = K.mesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), '#9AA0A6'); p.position.set(x, 1.6, z); scene.add(p); });
      K.car(scene, -2, 5.4, 0.2, '#B9B4A6', { flat: true }); [[-8, 8], [9, 9], [-2, -1]].forEach(([x, z]) => { const c = K.mesh(new THREE.CylinderGeometry(0.22, 0.25, 2, 6), '#6F8E4A'); c.position.set(x, 1, z); scene.add(c); });
      K.rock(scene, 8, -9, 1.2, '#BC9A70'); K.human(scene, 0, 1.5, 'rook', { ry: Math.PI / 4 }); K.human(scene, 3.5, 8, 'runner', { ry: -2.4, shirt: '#A5774E' });
    }
    K.lighting(scene, kind === 'snow' ? 'snow' : 'day', { target: V(0, 0, 0), shadow: 18, smap: 2048, fog: false, bg: '#F2EFE9' });
    const cam = K.isoCamera(w, h, V(0, -0.8, 0), 54, 30, 38, 45);
    return { cam };
  },
  // ---- 10: zombie / character portraits ----
  portrait(scene, w, h, T, kind) {
    K.reseed(kind.length * 7 + 3);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 24), K.mat('#E3DDD1')); disc.position.y = -0.06; disc.receiveShadow = true; scene.add(disc);
    const opts = { frostbitten: { k: 'walker', shirt: '#7F95A6' }, boss: { k: 'brute', shirt: '#4E3448', s: 1.12 }, armored: { k: 'walker', shirt: '#5E5A4E', armored: true }, partner: { k: 'rook', shirt: '#5E6E8A', scarf: '#3E8C8A', cap: '#6B4F3A' } }[kind] || { k: kind };
    const g = kind === 'dog' ? K.dog(scene, 0, 0, Math.PI / 4 + 0.2) : K.human(scene, 0, 0, opts.k, { ry: Math.PI / 4 + 0.2, shirt: opts.shirt, phase: 0.6, scale: opts.s || 1, armored: opts.armored, scarf: opts.scarf, cap: opts.cap });
    if (kind === 'frostbitten') g.traverse(m => { if (m.isMesh && m.material.color && m.material.color.getHexString().startsWith('9')) m.material = K.mat('#B9CFD8'); });
    if (kind === 'bloater') { const cloud = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8), new THREE.MeshBasicMaterial({ color: '#C6D86A', transparent: true, opacity: 0.18, depthWrite: false })); cloud.position.y = 1.2; scene.add(cloud); }
    K.lighting(scene, 'day', { target: V(0, 0, 0), shadow: 3, smap: 1024, fog: false, bg: '#F2EFE9', si: 2.6 });
    const big = kind === 'brute' || kind === 'boss';
    const cam = K.isoCamera(w, h, V(0, kind === 'crawler' || kind === 'dog' ? 0.4 : big ? 1.35 : 0.98, 0), kind === 'crawler' || kind === 'dog' ? 3.4 : big ? 5.6 : 4.2, 30, kind === 'crawler' || kind === 'dog' ? 30 : 20, 45);
    return { cam };
  },

  // ---- 16: v3 style sample — more realistic + stylized, blood on kill, perspective camera ----
  sample_v3(scene, w, h, T) {
    street(scene, T, { fight: true });
    // the kill: Rook mid-swing, a walker falling back, blood spray + pools
    if (T.rook2) K.rook2(scene, -2.4, 0.6, { ry: Math.PI / 2 - 0.15, pose: { rArm: [-2.3, 0, 0.25], rFore: [-0.5, 0, 0], lArm: [0.4, 0, 0.1], lLeg: [-0.3, 0, 0], rLeg: [0.25, 0, 0], lKnee: [0.35, 0, 0], rKnee: [0.1, 0, 0] } }); else K.human(scene, -2.4, 0.6, 'rook', { ry: Math.PI / 2 - 0.15, swing: true });
    const dying = K.human(scene, -0.9, 0.85, 'walker', { ry: -Math.PI / 2, shirt: '#5D6E80' });
    dying.rotation.z = 0; dying.rotation.x = 0; dying.children[0].rotation.x = -0.75; dying.children[0].position.set(0.25, -0.05, 0); dying.rotation.y = -Math.PI / 2;
    K.bloodPool(scene, -0.3, 0.9, 1.5, 4); K.bloodPool(scene, 0.5, 1.4, 0.9, 9); K.bloodPool(scene, -1.2, 0.2, 0.5, 12);
    K.bloodSpray(scene, V(-1.0, 1.75, 0.85), V(1, 0.6, 0.15), 26);
    // an earlier kill on the road
    const corpse = K.human(scene, 3.8, -1.8, 'walker', { ry: 0.4, shirt: '#7A6A55' }); corpse.rotation.x = -Math.PI / 2 + 0.08; corpse.position.y = 0.22; corpse.position.z += 0.9;
    K.bloodPool(scene, 3.8, -1.2, 1.7, 21); K.bloodPool(scene, 4.6, -0.6, 0.6, 33);
    // the rest of the group closing in
    K.human(scene, 1.6, 2.9, 'walker', { ry: -Math.PI / 2 - 0.5 }); K.human(scene, 2.9, 0.1, 'walker', { ry: -Math.PI / 2 + 0.2 });
    K.human(scene, 5.4, 2.3, 'walker', { ry: -Math.PI / 2 - 0.2 }); K.human(scene, 7.8, -2.6, 'runner', { ry: -Math.PI / 2 + 0.3 });
    K.realism(scene);
    K.lighting(scene, 'golden', { target: V(0, 0, 0), shadow: 26, smap: 4096, fn: 34, ff: 95 });
    const cam = K.isoCamera(w, h, V(0.4, 0.5, 0.9), 16.5, 38, 42, 45);
    return { cam, anchors: { hit: V(-0.8, 2.2, 0.85), rook: V(-2.4, 2.4, 0.6), corpse: V(3.8, 0.6, -1.0) } };
  },

  // ---- 34: realism sample — same scene as 16 with real PBR textures, HDRI light, alpha foliage, post ----
  async real_sample(scene, w, h, T) {
    street(scene, T, { fight: true });
    // the kill: Rook mid-swing, a walker falling back, blood spray + pools
    K.human(scene, -2.4, 0.6, 'rook', { ry: Math.PI / 2 - 0.15, swing: true });
    const dying = K.human(scene, -0.9, 0.85, 'walker', { ry: -Math.PI / 2, shirt: '#5D6E80' });
    dying.rotation.z = 0; dying.rotation.x = 0; dying.children[0].rotation.x = -0.75; dying.children[0].position.set(0.25, -0.05, 0); dying.rotation.y = -Math.PI / 2;
    K.bloodPool(scene, -0.3, 0.9, 1.5, 4); K.bloodPool(scene, 0.5, 1.4, 0.9, 9); K.bloodPool(scene, -1.2, 0.2, 0.5, 12);
    K.bloodSpray(scene, V(-1.0, 1.75, 0.85), V(1, 0.6, 0.15), 26);
    // an earlier kill on the road
    const corpse = K.human(scene, 3.8, -1.8, 'walker', { ry: 0.4, shirt: '#7A6A55' }); corpse.rotation.x = -Math.PI / 2 + 0.08; corpse.position.y = 0.22; corpse.position.z += 0.9;
    K.bloodPool(scene, 3.8, -1.2, 1.7, 21); K.bloodPool(scene, 4.6, -0.6, 0.6, 33);
    // the rest of the group closing in
    K.human(scene, 1.6, 2.9, 'walker', { ry: -Math.PI / 2 - 0.5 }); K.human(scene, 2.9, 0.1, 'walker', { ry: -Math.PI / 2 + 0.2 });
    K.human(scene, 5.4, 2.3, 'walker', { ry: -Math.PI / 2 - 0.2 }); K.human(scene, 7.8, -2.6, 'runner', { ry: -Math.PI / 2 + 0.3 });
    K.lighting(scene, 'golden', { target: V(0, 0, 0), shadow: 26, smap: 4096, fn: 34, ff: 95 });
    scene.traverse(o => { if (o.isHemisphereLight) o.intensity = 0.35; if (o.isDirectionalLight) { o.intensity = 3.4; o.shadow.radius = 3; o.shadow.bias = -0.0003; } });
    await RL.realify(scene, T.renderer, { terrainSize: 160, env: 0.6 });
    const cam = K.isoCamera(w, h, V(0.4, 0.5, 0.9), 16.5, 38, 42, 45);
    return { cam, post: 'real', anchors: { hit: V(-0.8, 2.2, 0.85), rook: V(-2.4, 2.4, 0.6), corpse: V(3.8, 0.6, -1.0) } };
  },

  // ---- 17: dog companion at night ----
  dog_night(scene, w, h, T) {
    const r = SHOTS.breach_night(scene, w, h, T);
    K.dog(scene, 13.7, 3.0, Math.PI / 2 + 0.3, { growl: true, s: 1.15 });
    r.anchors.dog = V(13.7, 1.2, 3.0); return r;
  },
  // ---- 18: survivors + visible base upgrades (day) ----
  survivors_day(scene, w, h, T) {
    compound(scene, T, {});
    K.lighting(scene, 'day', { target: V(0, 0, 0), shadow: 36, smap: T.smap, ff: 200 });
    [[-12.4, -10.4], [12.4, -10.4], [-12.4, 10.4], [12.4, 10.4]].forEach(([x, z]) => K.floodlight(scene, x, z, V(x * 0.3, 0, z * 0.3), { on: false }));
    K.solarPanels(scene, -2, -9.2, 3); K.solarPanels(scene, 3.5, -3.6, 2);
    K.human(scene, -10, 8.6, 'survivor', { ry: Math.PI * 0.75, y: 4.2 * 0.95 + 0.1, shirt: '#5E6A52' });        // guard on tower
    K.human(scene, 12.1, 3.2, 'survivor', { ry: Math.PI / 2, swing: true, shirt: '#7C6A55' }); K.barricade(scene, 13, 3.2, 2, Math.PI / 2); // mechanic
    K.human(scene, -2.2, -1.6, 'survivor', { ry: 0.6, shirt: '#E9E4D6' });                                       // medic
    K.human(scene, 3.3, 1.7, 'survivor', { ry: -2.4, shirt: '#8A4B3A' }); K.barrel(scene, 4.0, 1.0, '#3A3A38');  // cook at the smoker
    K.human(scene, 0.6, 6.8, 'rook', { ry: Math.PI, stride: 0.2 }); K.dog(scene, 1.6, 6.4, Math.PI * 0.9, { run: true });
    const cam = K.isoCamera(w, h, V(4.6, 0, -1.4), 50, 26, 50, 45);
    return { cam, anchors: { guard: V(-10, 6.5, 8.6), mech: V(12.1, 2.3, 3.2), medic: V(-2.2, 2.3, -1.6), cook: V(3.3, 2.3, 1.7), solar: V(-0.3, 1.5, -9.2), dog: V(1.6, 1.0, 6.4) } };
  },
  // ---- 20: rain, puddles, sneaking ----
  rain_street(scene, w, h, T) {
    street(scene, T, { fight: true });
    const rook = K.human(scene, -3, 1.6, 'rook', { ry: Math.PI / 2, stride: 0.15 }); rook.scale.set(1, 0.84, 1); rook.children[0].children[1] && (rook.children[0].children[1].rotation.x = 0.35);
    K.dog(scene, -4.3, 2.4, Math.PI / 2, { s: 1 });
    [[3.5, -1.8, 0.4], [5.4, -0.6, 2.4], [7.2, -2.4, 0.9]].forEach(([x, z, ry]) => K.human(scene, x, z, 'walker', { ry }));
    [[-1, 0.4, 1.6, 2], [2.8, 2.2, 1.1, 5], [-6, -2, 1.3, 8], [6, 1.8, 0.8, 11], [0.5, -2.6, 1.0, 13]].forEach(([x, z, r, sd]) => K.puddle(scene, x, z, r, sd));
    K.ring(scene, -3, 1.6, 3, '#9FC3D9', 0.7, true, 0.04);
    K.rain(scene, [-20, -16, 20, 16], 7000);
    K.lighting(scene, 'overcast', { target: V(0, 0, 0), shadow: 26, smap: T.smap });
    const cam = K.isoCamera(w, h, V(0.5, 0.3, 0.2), 19, 38, 44, 45);
    return { cam, anchors: { rook: V(-3, 2.1, 1.6), z: V(5.4, 2.3, -0.6), dog: V(-4.3, 1.1, 2.4) } };
  },
  // ---- 19: wandering trader at an outpost ----
  trader(scene, w, h, T) {
    K.reseed(31); K.terrain(scene, { size: 60, seg: 50, height: (x, z) => (Math.abs(z) < 4 ? 0 : (K.fbm(x * 0.1, z * 0.1) - 0.5) * 0.4) });
    K.road(scene, 0, 3, 50, 6, 'x', { curbs: false });
    K.shop(scene, -2, -5, { w: 9, d: 6, h: 3.6, wall: '#D8CDB8', sign: false, awning: '#7E4E34' });
    K.cart(scene, 3.5, 0.6, 0.2); K.human(scene, 5.6, 1.2, 'survivor', { ry: -Math.PI / 2 - 0.3, shirt: '#4F6B6A' });
    K.human(scene, 2.2, 2.6, 'rook', { ry: Math.PI / 2 - 0.6 }); K.dog(scene, 1.2, 3.4, Math.PI / 2 - 0.3);
    K.lampPost(scene, 8, -0.6, {}); K.crate(scene, 7, -1.6); K.barrel(scene, 6.2, -2); K.pine(scene, 12, -6, 1.3); K.pine(scene, -10, 9, 1.2); K.broadleaf(scene, 11, 8, 1.2);
    if (T.grass) K.grass(scene, [-25, -20, 25, 20], 2500, { avoid: (x, z) => (z > -0.5 && z < 6.5) || (x > -7 && x < 3 && z < -1.5 && z > -8.5) });
    K.lighting(scene, 'golden', { target: V(2, 0, 0), shadow: 16, smap: 2048, fn: 25, ff: 70 });
    return { cam: K.isoCamera(w, h, V(3, 0.6, 0.8), 17, 32, 38, 45) };
  },
  // ---- 23: co-op preview ----
  coop_street(scene, w, h, T) {
    street(scene, T, { fight: true });
    K.human(scene, -2.6, 0.2, 'rook', { ry: Math.PI / 2, swing: true });
    K.human(scene, -3.4, 2.2, 'rook', { ry: Math.PI / 2 + 0.3, shirt: '#5E6E8A', scarf: '#3E8C8A', cap: '#6B4F3A', swing: true });
    [[-0.9, 0.4], [-1.4, 2.6], [0.8, 1.6], [2.2, -0.8], [3, 2.8]].forEach(([x, z]) => K.human(scene, x, z, 'walker', { ry: -Math.PI / 2 }));
    K.bloodPool(scene, 0.6, -1.5, 1.2, 5);
    K.lighting(scene, 'day', { target: V(0, 0, 0), shadow: 24, smap: T.smap });
    return { cam: K.isoCamera(w, h, V(-0.5, 0.5, 0.8), 17, 38, 42, 45) };
  },

  // ---- 24: coast, river, lake access, boats ----
  coast_day(scene, w, h, T) {
    K.reseed(41);
    const hf = (x, z) => { const isl = Math.hypot(x + 6, z + 27); if (isl < 5) return 0.9 - isl * 0.12;
      let y = z > -3 ? (K.fbm(x * 0.08, z * 0.08) - 0.5) * 0.4 : -Math.min(3, (-3 - z) * 0.35);
      if (Math.abs(x + 16) < 3.2 && z > -4) y = Math.min(y, -1.4); return y; };
    K.terrain(scene, { size: 150, seg: 140, height: hf, color: (x, z, y) => y < -0.3 ? '#9E9070' : (y < 0.25 && (z < -1.2 || Math.abs(x + 16) < 4.5)) ? '#D2BE92' : (K.fbm(x * 0.07, z * 0.07) > 0.55 ? '#87A35E' : '#7A9553') });
    K.water(scene, 0, -38, 160, 72, -0.3); K.water(scene, -16, 20, 6.4, 46, -0.3, { color: '#46798F' });
    K.bridge(scene, -16, 7, 12, 0, true);
    K.road(scene, 6, 7, 40, 6, 'x', { curbs: false });
    K.dock(scene, 2, -2.5, 12); K.dock(scene, 2, -10, 5, Math.PI / 2, 1.8);
    K.boat(scene, -0.3, -8.5, 'rowboat', Math.PI / 2 + 0.1);
    K.boat(scene, -7, -6, 'raft', 0.4);
    const mb = K.boat(scene, 3, -16, 'motorboat', -0.35, { wake: true });
    K.human(mb, 0, 0.42 / 1 + 0.45, 'rook', { ry: Math.PI / 2, stride: 0 }).position.set(-0.3, 1.0, 0);
    K.dog(mb, -1.2, 0.3, Math.PI / 2).position.y = 0.95;
    // shipyard: trawler being restored on a slipway + shed
    K.boat(scene, 15, -5.2, 'trawler', 0.35, { y: -0.2, tilt: 0.06 });
    for (let i = 0; i < 4; i++) { const p = K.mesh(new THREE.BoxGeometry(0.12, 3.2, 0.12), K.P.woodD); p.position.set(12 + i * 2, 1.6, -2.6 + i * 0.7); scene.add(p); }
    K.shop(scene, 20, 0.5, { w: 7, d: 5, h: 3.4, wall: '#A99A7E', sign: false });
    K.lighthouse(scene, -6, -27, 9);
    K.cabin(scene, -4, 3.5, { w: 5.5, d: 4.5, h: 2.6 });
    [[-10, -5.2], [-11.5, -4.4], [-2.8, -4.9]].forEach(([x, z]) => K.human(scene, x, z, 'walker', { ry: Math.PI / 4, y: -0.55 }));
    [[-24, -2], [-26, 6], [-22, 12], [-9, 10], [8, 14], [16, 12], [26, 9], [-30, 14]].forEach(([x, z], i) => (i % 3 ? K.pine : K.broadleaf)(scene, x, z, 1.2));
    K.rock(scene, -3, -27.5, 1.2); K.rock(scene, -9, -24.5, 0.9);
    if (T.grass) K.grass(scene, [-40, -3, 40, 30], 5000, { avoid: (x, z) => hf(x, z) < 0.05 || (z > 4 && z < 10 && x > -14) || Math.abs(x + 16) < 4.6 || (x > -7.5 && x < -0.5 && z > 1 && z < 6) });
    K.lighting(scene, 'day', { target: V(0, 0, -8), shadow: 36, smap: T.smap, ff: 220 });
    const cam = K.isoCamera(w, h, V(-4, 0, -4), 56, 30, 48, 45);
    return { cam, anchors: { mb: V(3, 2.2, -16), row: V(-0.3, 0.8, -8.5), raft: V(-7, 1.5, -6), trawler: V(15, 4.5, -5.2), light: V(-6, 0.5, -27), bridge: V(-16, 2.5, 7), drowned: V(-10, 1.6, -5.2), river: V(-16, 0, 16) } };
  },
  // ---- 25: garage ----
  garage(scene, w, h, T) {
    K.reseed(51); K.terrain(scene, { size: 40, seg: 30, height: () => 0 });
    K.slab(scene, 0, 0, 10, 8, '#9E9A90', 0.05);
    const wall = (x, z, ww, dd, hh) => { const m = K.mesh(new THREE.BoxGeometry(ww, hh, dd), '#A99A7E'); m.position.set(x, hh / 2, z); scene.add(m); };
    wall(0, -4, 10, 0.25, 3.6); wall(-5, 0, 0.25, 8, 3.6);
    const roof = K.mesh(new THREE.BoxGeometry(10.6, 0.15, 8.6), '#6B6A66'); roof.position.set(0, 3.7, 0); roof.visible = false; scene.add(roof);
    // lift
    [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]].forEach(([a, b]) => { const p = K.mesh(new THREE.BoxGeometry(0.18, 1.7, 0.18), '#C8A43A', { m: 0.4 }); p.position.set(a, 0.85, b); scene.add(p); });
    K.pickup(scene, 0, 0, 0.0, '#5E7A8A', { y: 0.75, ram: true, rack: true });
    const bench = K.mesh(new THREE.BoxGeometry(3, 0.9, 0.8), K.P.wood2); bench.position.set(-2, 0.45, -3.4); scene.add(bench);
    K.tire(scene, 3.5, 2.6); K.tire(scene, 3.9, 2.0); K.tire(scene, 3.6, 2.3, 0.4);
    const eng = K.mesh(new THREE.BoxGeometry(0.9, 0.7, 0.7), '#5A5E62', { m: 0.6, r: 0.4 }); eng.position.set(-3.4, 0.35, 2.4); scene.add(eng);
    const bat = K.mesh(new THREE.BoxGeometry(0.4, 0.3, 0.3), '#2E3133'); bat.position.set(-2.4, 0.15, 2.9); scene.add(bat);
    K.barrel(scene, 4.2, -3.2, '#8C3A2E'); K.barrel(scene, 3.5, -3.4, '#8C3A2E'); K.crate(scene, -4.2, -3.2);
    K.human(scene, 2.4, 1.6, 'rook', { ry: -Math.PI / 2 - 0.4, swing: true }); K.dog(scene, -3, 0.8, 0.8);
    K.lighting(scene, 'golden', { target: V(0, 0, 0), shadow: 10, smap: 2048, fog: false, bg: '#2E3431' });
    const cam = K.isoCamera(w, h, V(0, 0.9, 0), 13, 32, 40, 45);
    return { cam, anchors: { engine: V(0.9, 1.6, 0), wheels: V(1.3, 1.1, 0.9), bed: V(-1.3, 1.9, 0), ram: V(2.25, 1.1, 0) } };
  },
  // ---- 26: boat portraits ----
  boatp(scene, w, h, T, kind) {
    K.reseed(61);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(kind === 'trawler' ? 7.5 : 4.2, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4F86A3', roughness: 0.1, metalness: 0.2 })); disc.position.y = -0.3; disc.receiveShadow = true; scene.add(disc);
    K.boat(scene, 0, 0, kind, 0.5);
    K.lighting(scene, 'day', { target: V(0, 0, 0), shadow: 8, smap: 1024, fog: false, bg: '#F2EFE9' });
    const d = { raft: 9, rowboat: 9, motorboat: 11.5, trawler: 19 }[kind];
    return { cam: K.isoCamera(w, h, V(0, kind === 'trawler' ? 1.5 : 0.4, 0), d, 30, 32, 45) };
  },
  // ---- 27: farming ----
  farm_day(scene, w, h, T) {
    K.reseed(71); K.terrain(scene, { size: 120, seg: 100, height: (x, z) => (Math.abs(x) < 20 && Math.abs(z) < 16 ? 0 : (K.fbm(x * 0.05, z * 0.05) - 0.5) * 0.6) });
    K.concreteWall(scene, -7, -9, 14, 'x'); K.concreteWall(scene, -14, -3, 12, 'z');
    K.greenhouse(scene, -9, -5.5, 5, 3.2, 2.2);
    for (let i = 0; i < 2; i++) { K.slab(scene, -9.5, -0.8 + i * 1.8, 4, 1.1, K.P.wood2, 0.2); for (let k = 0; k < 5; k++) K.crop(scene, -11.2 + k * 0.8, -0.8 + i * 1.8, i ? 'cabbage' : 'lettuce', 3).position.y = 0.3; }
    K.waterTank(scene, -5, -6.8, 1); K.sprinkler(scene, 1, 1.5);
    // outside fields (east of the wall gap)
    K.field(scene, 1, -4.6, 5.6, 4, 'corn', (a, b) => (a < 0 ? 3 : 2));
    K.field(scene, 1, 1.5, 5.6, 4, 'wheat', 3, 0.5);
    K.field(scene, 7.6, -4.6, 5, 4, 'pumpkin', (a, b) => (b > 0 ? 3 : 2), 1.0);
    K.field(scene, 7.6, 1.5, 5, 4, 'sunflower', (a, b) => (a + b > 0 ? 3 : 2), 0.9);
    K.field(scene, 1, 7, 5.6, 3, 'potato', 1);
    K.slab(scene, 6.5, 6.6, 3.4, 2.2, '#6E5A44', 0.05); for (let i = 0; i < 6; i++) K.slab(scene, 5.6 + Math.random() * 2, 6 + Math.random() * 1.2, 0.25, 0.4, '#3E3226', 0.07, Math.random() * 3);
    K.scarecrow(scene, 4.3, -1.6);
    const comp = K.mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), '#5E4B36'); comp.position.set(-4.5, 0.4, 3); scene.add(comp); const top = K.mesh(new THREE.BoxGeometry(1.1, 0.1, 1.1), '#3E3226'); top.position.set(-4.5, 0.82, 3); scene.add(top);
    K.slab(scene, -2, 0, 0.6, 18, '#4F7C9E', 0.05); // irrigation ditch
    K.human(scene, -1.2, -1.2, 'survivor', { ry: Math.PI / 2, shirt: '#6E8A5A' }); K.human(scene, 4.8, -0.2, 'rook', { ry: -Math.PI / 4 });
    K.dog(scene, 10.6, -1, -Math.PI / 2, { run: true });
    for (let i = 0; i < 4; i++) { const c = K.mesh(new THREE.ConeGeometry(0.12, 0.35, 4).rotateZ(Math.PI / 2), '#1E1E1E'); c.position.set(11.5 + i * 0.6, 1.6 + i * 0.3, -2 - i * 0.4); scene.add(c); }
    [[16, -10], [18, 4], [-18, 8], [12, 12], [-16, -14], [20, -4]].forEach(([x, z], i) => (i % 2 ? K.pine : K.broadleaf)(scene, x, z, 1.2));
    if (T.grass) K.grass(scene, [-30, -25, 30, 25], 5000, { avoid: (x, z) => (x > -14.5 && x < 11 && z > -9.5 && z < 9) });
    K.lighting(scene, 'golden', { target: V(0, 0, 0), shadow: 22, smap: T.smap, fn: 40, ff: 120 });
    const cam = K.isoCamera(w, h, V(0, 0, 0), 31, 32, 46, 45);
    return { cam, anchors: { corn: V(1, 2, -4.6), wheat: V(1, 1, 1.5), pumpkin: V(7.6, 0.8, -4.6), sun: V(7.6, 2.3, 1.5), potato: V(1, 0.6, 7), green: V(-9, 3.4, -5.5), scare: V(4.3, 2.6, -1.6), spr: V(1, 1.4, 1.5), trample: V(6.5, 0.3, 6.6), compost: V(-4.5, 1.1, 3), crows: V(12.5, 2.4, -2.8) } };
  },
  // ---- 28: fishing at dawn ----
  fishing_dawn(scene, w, h, T) {
    K.reseed(81);
    const hf = (x, z) => { if (z > -4 && z < 6) { const d = Math.min(z + 4, 6 - z); return d < 1.5 ? 0.1 - d : -1.4; } return 0.1 + (K.fbm(x * 0.09, z * 0.09) - 0.5) * 0.5; };
    K.terrain(scene, { size: 90, seg: 90, height: hf, color: (x, z, y) => y < -0.3 ? '#6E6A55' : y < 0.15 ? '#B8A57E' : (K.fbm(x * 0.08, z * 0.08) > 0.5 ? '#829C59' : '#748F50') });
    K.water(scene, 0, 1, 90, 10.5, -0.3, { color: '#56808F' });
    K.dock(scene, 0, 8, 4.4, 0, 1.6);
    K.human(scene, 0.1, 4.2, 'rook', { ry: Math.PI, weapon: false, stride: 0.02 });
    const rod = K.mesh(new THREE.CylinderGeometry(0.015, 0.03, 2.6, 5), '#3B3127'); rod.position.set(0.55, 1.9, 3.3); rod.rotation.set(-0.9, 0, -0.35); scene.add(rod);
    K.fishingLine(scene, V(0.95, 2.95, 2.4), V(1.6, -0.25, -1.4));
    K.dog(scene, -1.1, 5.4, Math.PI * 0.85);
    K.fishTrap(scene, 5.5, 4.6); K.boat(scene, -3.2, 5.0, 'rowboat', -0.2);
    [[3, -0.5], [-4, 0.8], [7, 1.8], [-1, -2.2]].forEach(([x, z]) => K.ring(scene, x, z, 0.5, '#1A2A33', 0, false, 0.35).position.y = -0.27);
    K.crate(scene, -0.6, 7.2, 0.4, 0.5);
    [[-8, 10], [-4, 12], [6, 11], [10, 9], [-10, -8], [-5, -9], [2, -10], [8, -8.5], [12, -11], [-14, -11]].forEach(([x, z], i) => (i % 3 ? K.pine : K.broadleaf)(scene, x, z, 1.25));
    K.deadTree(scene, 13, 7.5, 1.1);
    if (T.grass) K.grass(scene, [-30, -25, 30, 25], 5000, { avoid: (x, z) => z > -5 && z < 7.2 });
    K.lighting(scene, 'golden', { target: V(0, 0, 1), shadow: 18, smap: T.smap, fn: 16, ff: 60, si: 2.7 });
    scene.fog.color.set('#EBD6B6');
    const cam = K.isoCamera(w, h, V(0.6, 0, 2.2), 19, 34, 36, 45);
    return { cam, anchors: { bob: V(1.6, 0, -1.4), rook: V(0.1, 2.3, 4.2), trap: V(5.5, 0.6, 4.6), fish: V(3, 0, -0.5), boat: V(-3.2, 1, 5) } };
  },
  // ---- 29: power-grid restoration at night ----
  grid_night(scene, w, h, T) {
    K.reseed(91); K.terrain(scene, { size: 140, seg: 110, height: (x, z) => (Math.abs(z) < 5 ? 0 : (K.fbm(x * 0.06, z * 0.06) - 0.5) * 0.4) });
    K.road(scene, 0, 0, 90, 7, 'x');
    K.substation(scene, -14, -10, true);
    const poles = [[-24, -4.6], [-12, -4.6], [0, -4.6], [12, -4.6], [24, -4.6]].map(([x, z]) => K.powerPole(scene, x, z, 0));
    for (let i = 1; i < poles.length; i++) K.wires(scene, poles[i - 1], poles[i], 0.9);
    [-16, -8, 0].forEach(x => K.lampPost(scene, x, 4.4, { on: true, ry: Math.PI / 2, i: 30 }));
    [8, 15].forEach(x => K.lampPost(scene, x, 4.4, { on: false, ry: Math.PI / 2 }));
    K.house(scene, -6, -12, { w: 7, d: 6, wall: K.P.sidingA, windows: 'lit', lightsOn: true });
    K.house(scene, 5, -12, { w: 7, d: 6, wall: K.P.sidingD, windows: ['lit', 'clean'], lightsOn: true });
    K.house(scene, 17, -12, { w: 7, d: 6, wall: K.P.sidingB, windows: 'boarded', roof: K.P.roofGrey });
    K.shop(scene, -22, 12, { w: 9, d: 6, wall: '#BDB3A2', litAt: () => true });
    [[8, 1.5], [10, -1], [12, 2.5], [13.5, 0], [9.5, 3.4], [11, -2.2], [14.5, 3]].forEach(([x, z]) => K.human(scene, x, z, 'walker', { ry: Math.random() * 6 }));
    K.human(scene, -6, 0.5, 'rook', { ry: Math.PI / 2 }); K.dog(scene, -7.2, 1.4, Math.PI / 2);
    K.car(scene, 2, 1.6, Math.PI, '#6F7F70');
    [[-30, -16], [30, -16], [8, 14], [26, 12], [-8, 14]].forEach(([x, z]) => K.pine(scene, x, z, 1.3));
    if (T.grass) K.grass(scene, [-40, -25, 40, 25], 5000, { avoid: (x, z) => Math.abs(z) < 5.2 || (z < -8 && z > -16) || (x < -16 && z > 8) });
    K.lighting(scene, 'night', { target: V(0, 0, 0), shadow: 30, smap: T.smap, hemi: 0.5 });
    const cam = K.isoCamera(w, h, V(0, 0, -3), 54, 28, 50, 45);
    return { cam, anchors: { sub: V(-14, 3, -10), lit: V(-8, 4.6, 4.4), dark: V(11, 3, 1), rook: V(-6, 2.3, 0.5) } };
  },

  // ---- 30: the whole home base, fully built (base level 5) ----
  base_full(scene, w, h, T) {
    K.reseed(101);
    const hf = (x, z) => (x < -21 ? -Math.min(2.5, (-21 - x) * 0.4) : (Math.abs(x) < 34 && Math.abs(z) < 20 ? 0 : (K.fbm(x * 0.05, z * 0.05) - 0.5) * 0.7));
    const D = !!T.dio, BY = D ? -0.12 : undefined;
    if (D) { // floating diorama island (original deck style)
      const pts = [[-40, -14], [-34, -24], [-12, -27], [22, -26], [38, -18], [42, 0], [38, 20], [20, 27], [-10, 28], [-34, 24], [-41, 10]];
      const sh = new THREE.Shape(); pts.forEach(([x, z], i) => i ? sh.lineTo(x, -z) : sh.moveTo(x, -z));
      const g = new THREE.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, -5, 0);
      const isl = new THREE.Mesh(g, [K.mat('#9BC26E'), K.mat('#A86F3E', { r: 1 })]); isl.receiveShadow = true; scene.add(isl);
      const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.5, 0), [K.mat('#9BC26E'), K.mat('#6E9A4A')]); rim.scale.set(1.002, 1, 1.002); scene.add(rim);
      K.slab(scene, -29, 0, 20, 44, '#E3CFA0', 0.02); K.water(scene, -29.5, 0, 17, 40, 0.16, { color: '#6FA8CF', op: 0.95 });
    } else {
      K.terrain(scene, { size: T.v3 ? 440 : 200, seg: T.v3 ? 240 : 160, height: hf, color: (x, z, y) => y < -0.3 ? '#8E8468' : (x < -19 && x > -23) ? '#D2BE92' : (K.fbm(x * 0.07, z * 0.07) > 0.55 ? '#87A35E' : '#7A9553') });
      T.v3 ? K.water(scene, -110, -60, 180, 440, -0.3) : K.water(scene, -60, 0, 76, 120, -0.3);
    }
    // walls 32 x 28 with south gate
    K.concreteWall(scene, 0, -14, 32, 'x'); K.concreteWall(scene, -16, 0, 28, 'z', { gapAt: i => i === 8 }); K.concreteWall(scene, 16, 0, 28, 'z', { gapAt: i => i === 9 });
    K.concreteWall(scene, -9.5, 14, 13, 'x'); K.concreteWall(scene, 9.5, 14, 13, 'x');
    const gate = new THREE.Group(); [-1, 1].forEach(sd => { const l = K.mesh(new THREE.BoxGeometry(2.4, 2.1, 0.15), K.P.wood2); l.position.set(sd * 1.25, 1.05, 0); gate.add(l); }); gate.position.set(0, 0, 14); scene.add(gate);
    D ? K.road(scene, 0, 21, 12, 6, 'z', { curbs: false, lines: false }) : K.road(scene, 0, 34, 40, 6, 'z', { curbs: false, lines: false }); K.slab(scene, 0, 4, 2.6, 20, K.P.sand, 0.04); K.slab(scene, -4, -2, 8, 2.4, K.P.sand, 0.045);
    // home: two-storey cabin + roof radio mast
    K.house(scene, -8, -7.5, { w: 9, d: 6.5, h: 5.2, wall: K.P.wood, roof: K.P.roof, porch: true, windows: 'clean', doorX: 2 });
    const mast = K.mesh(new THREE.CylinderGeometry(0.08, 0.12, 6, 6), '#8B9196', { m: 0.5 }); mast.position.set(-5, 10.5, -8.5); scene.add(mast);
    [0, 1, 2].forEach(i => { const b = K.mesh(new THREE.BoxGeometry(1.4 - i * 0.35, 0.06, 0.06), '#8B9196'); b.position.set(-5, 9 + i * 1.4, -8.5); scene.add(b); });
    // bunkhouse for survivors
    K.house(scene, -8, 4.5, { w: 6, d: 4.5, h: 2.6, wall: K.P.sidingD, roof: K.P.roofGrey, windows: 'clean', chimney: false });
    K.greenhouse(scene, 3, -10, 6, 3.4, 2.4);
    K.solarPanels(scene, 7.5, -12.6, 4);
    K.generatorShed(scene, 13, -8.5, { ry: -Math.PI / 2 });
    K.waterTank(scene, -14.2, -12, 2);
    K.gardenBed(scene, -12.5, 9.5); K.gardenBed(scene, -12.5, 11.6);
    // workshop row: sawhorse, scrap furnace, smoker, oil press, compost
    const ws = (x, z, w2, h2, d2, col) => { const m = K.mesh(new THREE.BoxGeometry(w2, h2, d2), col); m.position.set(x, h2 / 2, z); scene.add(m); return m; };
    ws(4, -2, 2.2, 0.9, 0.9, K.P.wood2); ws(7, -2, 1.4, 1.5, 1.4, '#6E6A62'); const ch = K.mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.6, 6), '#4A4844'); ch.position.set(7.3, 2.2, -2); scene.add(ch);
    K.barrel(scene, 9.6, -2, '#3A3A38'); ws(11.6, -2, 1.2, 1.3, 1.0, '#8A7A5A'); ws(-2, 9.5, 1.3, 0.9, 1.3, '#5E4B36');
    // garage with pickup
    ws(10.5, 6.2, 8, 3.4, 0.25, '#A99A7E'); ws(14.4, 9, 0.25, 3.4, 5.8, '#A99A7E'); const gr = K.mesh(new THREE.BoxGeometry(8.4, 0.14, 6.2), '#6B6A66'); gr.position.set(10.5, 3.45, 9); scene.add(gr);
    K.pickup(scene, 10.4, 9.4, Math.PI / 2 + 0.05, '#5E7A8A', { ram: true, rack: true });
    K.watchtower(scene, 13.2, 11.3, 0.9); K.watchtower(scene, -13.2, -1.2, 0.9);
    [[-15.4, -13.4], [15.4, -13.4], [-15.4, 13.4], [15.4, 13.4]].forEach(([x, z]) => K.floodlight(scene, x, z, V(x * 0.4, 0, z * 0.4), { on: false }));
    K.sandbags(scene, -3.6, 15.4, 2.6); K.sandbags(scene, 3.6, 15.4, 2.6);
    [[-2.5, 17.5], [2.5, 17.5]].forEach(([x, z]) => { const s2 = K.mesh(new THREE.BoxGeometry(1.8, 0.12, 0.9), K.P.woodD); s2.position.set(x, 0.06, z); scene.add(s2); });
    // fields east, fenced
    K.field(scene, 22, -7, 7, 5, 'corn', 3); K.field(scene, 30, -7, 6, 5, 'sunflower', 3, 0.9);
    K.field(scene, 22, -0.5, 7, 5, 'wheat', 3, 0.5); K.field(scene, 30, -0.5, 6, 5, 'pumpkin', (a, b) => (a > 0 ? 3 : 2), 1.0);
    K.field(scene, 22, 6, 7, 4, 'potato', 2); K.scarecrow(scene, 26.4, 3);
    K.woodFence(scene, 26, -10.6, 16, 0); K.woodFence(scene, 26, 9, 16, 0); K.woodFence(scene, 34, -0.8, 19.6, Math.PI / 2);
    // west gate to the lake: dock, boats, fish traps
    K.slab(scene, -19, 2, 6, 2.2, K.P.sand, 0.04);
    K.dock(scene, -21.5, 2, 9, Math.PI / 2, 2);
    K.boat(scene, -26.5, -0.3, 'rowboat', 0.05, { y: BY }); K.boat(scene, -27.5, 4.6, 'motorboat', 0.1, { y: BY });
    K.fishTrap(scene, -24, 8.5, D ? 0.1 : -0.2); K.fishTrap(scene, -25, -4, D ? 0.1 : -0.2);
    // people
    K.human(scene, 0.5, 6, 'rook', { ry: Math.PI }); K.dog(scene, 1.5, 6.5, Math.PI * 0.9);
    K.human(scene, 5, -1, 'survivor', { ry: 0, shirt: '#8A4B3A' }); K.human(scene, 21, 3, 'survivor', { ry: -1, shirt: '#6E8A5A' });
    K.human(scene, 13.2, 11.3, 'survivor', { ry: 0.8, y: 3.9, shirt: '#5E6A52' }); K.human(scene, -22.5, 2.2, 'survivor', { ry: -Math.PI / 2, shirt: '#4F6B6A' });
    if (D) { for (let i = 0; i < 70; i++) { const a = (i / 70) * Math.PI * 2, k = 0.86 + (i % 3) * 0.05; const x = Math.cos(a) * 37 * k, z = Math.sin(a) * 23 * k; if (x < -18 || (Math.abs(x) < 5 && z > 0) || (x > 17 && x < 35 && z > -11 && z < 10)) continue; (i % 4 ? K.pine : K.broadleaf)(scene, x, z, 1.25, i % 4 ? { cols: ['#7BA857', '#6E9A4A', '#5A8441', '#4E7838'] } : {}); }
      [[-36, -18], [-37, 17], [-31, 22], [-33, -21]].forEach(([x, z]) => K.pine(scene, x, z, 1.2, { cols: ['#7BA857', '#6E9A4A', '#5A8441', '#4E7838'] })); }
    else for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, r = 44 + (i % 6) * 4; const x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 0.8; if (x < -24 || (Math.abs(x) < 5 && z > 0)) continue; (i % 4 ? K.pine : K.broadleaf)(scene, x, z, 1.3); }
    if (T.grass) K.grass(scene, D ? [-19, -23, 38, 24] : [-20, -40, 60, 40], D ? 5000 : 9000, { color: D ? ['#A5CA78', '#9BC26E', '#8DB563', '#B2D186'] : undefined, avoid: (x, z) => (Math.abs(x) < 16.4 && Math.abs(z) < 14.4) || (x > 17.5 && x < 34.5 && z > -10.5 && z < 9) || (Math.abs(x) < 3.5 && z > 14) || x < -18 || (D && (Math.abs(x / 38) ** 2 + Math.abs(z / 24) ** 2 > 0.95)) });
    if (T.v3) { // open-world context beyond the walls + v3 realism look
      K.road(scene, 38, -80, 130, 6, 'z', { curbs: false });
      const poles = [[33.5, -14], [33.5, -32], [33.5, -50], [33.5, -68], [33.5, -86], [33.5, -104]].map(([x, z]) => K.powerPole(scene, x, z, Math.PI / 2));
      for (let i = 1; i < poles.length; i++) K.wires(scene, poles[i - 1], poles[i], 1.0);
      K.house(scene, 48, -58, { w: 7, d: 6, wall: K.P.sidingA, windows: ['boarded', 'clean'], ry: -Math.PI / 2 }); K.house(scene, 48, -74, { w: 7, d: 6, wall: K.P.sidingB, roof: K.P.roofGrey, ruined: true, ry: -Math.PI / 2 });
      K.house(scene, 27, -66, { w: 7, d: 6, wall: K.P.sidingD, roof: K.P.roofRust, ry: Math.PI / 2 }); K.shop(scene, 50, -94, { w: 10, d: 7, wall: '#BDB3A2', awning: '#8C5A3C', ry: -Math.PI / 2 });
      K.car(scene, 38.6, -40, Math.PI / 2 + 0.25, '#8A4B3A', { flat: true }); K.car(scene, 36.5, -82, -Math.PI / 2, '#6F7F70');
      K.human(scene, 40, -48, 'walker', { ry: 0.4 }); K.human(scene, 37, -54, 'walker', { ry: 0.2 }); K.human(scene, 42, -62, 'walker', { ry: 3 });
      for (let i = 0; i < 48; i++) { const x = 64 + (i % 8) * 6 + Math.sin(i) * 2, z = -30 - Math.floor(i / 8) * 10 + Math.cos(i) * 2; K.pine(scene, x, z, 1.3); }
      for (let i = 0; i < 36; i++) { const x = -16 + (i % 9) * 5.5, z = -36 - Math.floor(i / 9) * 8; K.pine(scene, x, z, 1.25); }
      K.realism(scene);
      K.lighting(scene, 'golden', { target: V(6, 0, -6), shadow: 64, smap: 4096, fn: 85, ff: 260 });
    }
    else if (D) K.lighting(scene, 'day', { target: V(0, 0, 0), shadow: 50, smap: 4096, fog: false, bg: '#F7F5F0', hemi: 1.5, si: 3.2 });
    else K.lighting(scene, 'day', { target: V(2, 0, 0), shadow: 48, smap: 4096, ff: 260 });
    const cam = T.v3 ? K.isoCamera(w, h, V(4, 0, -6), 104, 38, 34, 45) : D ? K.isoCamera(w, h, V(1, -4, 2), 150, 30, 42, 45) : K.isoCamera(w, h, V(2, 0, 1), 92, 30, 52, 45);
    const A = { road: V(38, 1, -60), town: V(36, 4, -70), forest: V(6, 7, -48), lake: V(-30, 0, 6), poles: V(33.5, 8, -32), walkers: V(39, 2.4, -52), southroad: V(0, 0.5, 32), cabin: V(-8, 8, -7.5), mast: V(-5, 13.6, -8.5), bunk: V(-8, 5, 4.5), green: V(3, 3.4, -10), solar: V(9.5, 1.6, -12.6), gen: V(13, 2.6, -8.5), tanks: V(-13.4, 2.6, -12), beds: V(-12.5, 0.8, 10.5), work: V(7, 2.4, -2), garage: V(10.5, 4.2, 9), tower: V(-13.2, 6.5, -1.2), gate: V(0, 2.6, 14), fields: V(26, 2.4, -2), dock: V(-25, 1.2, 2), boats: V(-27.5, 1.8, 4.6), traps: V(-24, 0.6, 8.5) };
    return { cam, anchors: A };
  },

  // ---- 32: the whole base in the original deck style (floating diorama) ----
  base_v3(scene, w, h, T) { return SHOTS.base_full(scene, w, h, { ...T, v3: true }); },
  base_dio(scene, w, h, T) { return SHOTS.base_full(scene, w, h, { ...T, dio: true }); },
  // ---- 31: island outpost option ----
  island_outpost(scene, w, h, T) {
    K.reseed(111);
    const hf = (x, z) => { const d = Math.hypot(x * 0.95, z * 1.1); return d < 10 ? 0.25 + (K.fbm(x * 0.2, z * 0.2) - 0.5) * 0.2 : 0.25 - (d - 10) * 0.6; };
    K.terrain(scene, { size: 90, seg: 90, height: hf, color: (x, z, y) => y < -0.25 ? '#8E8468' : y < 0.3 && Math.hypot(x, z) > 8.6 ? '#D2BE92' : (K.fbm(x * 0.2, z * 0.2) > 0.5 ? '#87A35E' : '#7A9553') });
    K.water(scene, 0, 0, 120, 120, -0.3);
    const o = { h: 2.0 }; K.concreteWall(scene, 0, -6, 12, 'x', o); K.concreteWall(scene, -6, 0, 12, 'z', o); K.concreteWall(scene, 6, 0, 12, 'z', o); K.concreteWall(scene, -3.8, 6, 4.4, 'x', o); K.concreteWall(scene, 3.8, 6, 4.4, 'x', o);
    K.cabin(scene, -1.8, -2.6, { w: 5, d: 3.6, h: 2.5, porch: false, doorX: 0.8 }); K.waterTank(scene, 3.4, -4.4, 1); K.gardenBed(scene, 2.6, 2.6, 2.6, 1.0);
    K.floodlight(scene, 5.5, 5.5, V(0, 0, 9), { on: false, h: 4 }); K.floodlight(scene, -5.5, -5.5, V(-9, 0, -9), { on: false, h: 4 });
    K.dock(scene, 0, 16.5, 7.5, 0, 1.8); K.boat(scene, 2.4, 13.4, 'rowboat', Math.PI / 2 + 0.1); K.boat(scene, -2.8, 14.4, 'motorboat', Math.PI / 2 - 0.1);
    K.fishTrap(scene, 9.5, 3); K.crate(scene, 1.6, 4.4); K.barrel(scene, -3.8, 4.2, '#8C3A2E');
    K.human(scene, 0, 7.4, 'rook', { ry: 0 }); K.dog(scene, 1, 7.9, 0.3);
    [[-8.6, 3], [7.8, -5.8], [-6.5, -7.4], [8.4, 6.6]].forEach(([x, z]) => K.pine(scene, x, z, 1.05));
    [[-12.5, 6.5], [-13.2, 4.6]].forEach(([x, z]) => K.human(scene, x, z, 'walker', { ry: 1, y: -0.75 }));
    if (T.grass) K.grass(scene, [-11, -11, 11, 11], 1200, { avoid: (x, z) => (Math.abs(x) < 6.3 && Math.abs(z) < 6.3) || Math.hypot(x, z) > 8.4 });
    K.lighting(scene, 'day', { target: V(0, 0, 1), shadow: 20, smap: 2048, ff: 160 });
    return { cam: K.isoCamera(w, h, V(0, 0, 2), 36, 30, 46, 45), anchors: { walls: V(6, 2.4, 0), dock: V(0, 0.8, 12.5), drowned: V(-12.8, 1.4, 5.6) } };
  },

  // ---- 35: detailed Rook ----
  rook2(scene, w, h, T, view = 'hero') {
    K.reseed(7);
    if (view === 'hero') {
      K.terrain(scene, { size: 40, seg: 40, height: (x, z) => (K.fbm(x * 0.2, z * 0.2) - 0.5) * 0.12 });
      K.slab(scene, 0.4, -0.4, 3.2, 9, K.P.asphalt, 0.03, 0.6);
      K.rook2(scene, 0, 0, { ry: 0.3, pose: { head: [0.02, 0.05, 0] } });
      K.car(scene, -5.5, -6.5, 0.5, '#8A4B3A', { trunkOpen: true }); K.crate(scene, 1.8, -1.6, 0, 0.8, 0.3); K.barrel(scene, 2.4, -2.6, '#3F5E77');
      K.woodFence(scene, 0, -5.5, 10, 0.1, true); K.pine(scene, -7, -9, 1.5); K.pine(scene, 5, -10, 1.6); K.bush(scene, 2.6, 0.6, 0.9); K.rock(scene, -1.6, 1.4, 0.7);
      if (T.grass) K.grass(scene, [-10, -10, 10, 10], 1600, { s: 0.6, avoid: (x, z) => Math.hypot(x, z) < 0.9 || Math.abs((x - 0.4) * Math.cos(0.6) - (z + 0.4) * Math.sin(0.6)) < 1.7 });
      K.realism(scene);
      K.lighting(scene, 'golden', { target: V(0, 0.9, 0), shadow: 6, smap: 4096, fn: 9, ff: 32 });
      return { cam: K.isoCamera(w, h, V(-0.1, 0.92, -0.3), 5.0, 30, 16, 25) };
    }
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 32), K.mat('#E3DDD1')); disc.position.y = -0.03; disc.receiveShadow = true; scene.add(disc);
    const ry = { front: 0, three: 0.75, side: Math.PI / 2, back: Math.PI }[view];
    K.rook2(scene, 0, 0, { ry, pose: { lArm: [0, 0, 0.05], rArm: [0, 0, -0.05], lFore: [-0.15, 0, 0], rFore: [-0.15, 0, 0], lLeg: [0, 0, 0], rLeg: [0, 0, 0], lKnee: [0, 0, 0], rKnee: [0, 0, 0], head: [0, 0, 0] }, crowbar: false });
    K.realism(scene);
    K.lighting(scene, 'golden', { target: V(0, 0.9, 0), shadow: 2, smap: 2048, fog: false, bg: '#F2EFE9', si: 2.6, hemi: 1.3 });
    return { cam: K.isoCamera(w, h, V(0, 0.95, 0), 3.7, 32, 6, 0) };
  },
  sample_v3_rook2(scene, w, h, T) { return SHOTS.sample_v3(scene, w, h, { ...T, rook2: true }); },
  street_day(scene, w, h, T) {
    const a = street(scene, T);
    K.lighting(scene, 'day', { target: V(-1, 0, 0), shadow: 30, smap: T.smap });
    const cam = K.isoCamera(w, h, V(-3.2, 0, -1.6), 37, 26, 50, 45);
    return { cam, anchors: { trunk: V(-5.2, 1.5, -1.4), rook: V(-6, 2.3, -0.9), z1: V(0.8, 2.3, 2.0), z3: V(7.2, 2.3, -2.6) } };
  },
};

export async function renderShot(name, canvas, w, h, tier = 'high') {
  const renderer = K.makeRenderer(canvas, w, h, tier, ALPHA.test(name)); const T = { ...TIERS[tier], renderer }; renderer.setPixelRatio(T.pr); renderer.setSize(w, h, true);
  renderer.shadowMap.enabled = T.shadows;
  const scene = new THREE.Scene();
  const [nm, arg] = name.split(':'); const { cam, anchors = {}, post } = await SHOTS[nm](scene, w, h, T, arg);
  scene.traverse(o => { if (o.isLight && o.shadow && !T.shadows) o.castShadow = false; });
  if (!T.shadows) { const chars = []; scene.traverse(o => o.userData.char && chars.push(o)); chars.forEach(c => K.blob(scene, c.position.x, c.position.z, c.userData.char === 'brute' ? 0.7 : 0.45, 0.32)); }
  if (ALPHA.test(name)) { scene.background = null; renderer.setClearColor(0x000000, 0); }
  if (post === 'real') RL.realPost(renderer, scene, cam, w, h); else finish(renderer, scene, cam, w, h, T);
  const out = {}; for (const [k, v] of Object.entries(anchors)) out[k] = K.toScreen(v, cam, w, h).map(n => Math.round(n));
  return out;
}
export const SHOT_NAMES = () => Object.keys(SHOTS);
