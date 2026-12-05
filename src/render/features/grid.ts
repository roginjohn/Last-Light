import * as THREE from 'three';
import { BuildKit, lampPost } from '../../assets';
import { charger, downedPole, freezer, tankPump } from '../../assets/builders/grid';
import type { Content } from '../../content';
import type { Grid } from '../../sim/grid';
import type { QualityPreset } from '../quality';
import { bakeStatic } from '../staticBatch';

type Rules = NonNullable<Content['balance']['grid']>;

/** A lamp head hangs this high (the lamp-post builder's head, 4.2 m post). */
const HEAD = 4.0;

/** A soft round glow (white centre to clear edge) for sprites and light pools. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Rekindle the Grid on screen (B46, mockup 29: lit corridors).
 * - **Far lights:** every lit streetlight in town glows at dusk and night as an emissive point,
 *   unfogged, so lit corridors read from far away.
 * - **Pools:** a warm additive pool on the ground under each, and real point lights on the nearest few to Rook (by quality tier).
 * - **Grid props:** a hum glow over each repaired substation, sparks at broken ones and at downed lines
 *   (a snapped pole), the freezers, chargers and the tank pump with a status lamp (green lit, red dark),
 *   and the poles for yard lights where a zone has no streetlights.
 * Loads in its own chunk with the grid.
 */
export function createGridFx(
  scene: THREE.Scene,
  grid: Grid,
  rules: Rules,
  ground: (x: number, z: number) => number,
  preset: QualityPreset,
): { update(dt: number, focus: { x: number; z: number } | null): void } {
  const root = new THREE.Group();
  root.name = 'grid';
  scene.add(root);
  const glow = glowTexture();
  const kit = new BuildKit('grid');

  // Yard-light poles (their head is the lamp's point; the post stands an arm's length back).
  // They never move, so they're baked into a few meshes for the whole map (B58: they were 4 draws each).
  const posts = new THREE.Group();
  for (const l of grid.lamps())
    if (l.pole) posts.add(lampPost(kit.reseed(`pole-${l.x}-${l.z}`), l.x - 0.9, l.z, 0).translateY(ground(l.x - 0.9, l.z)));
  const baked = bakeStatic(posts, { coarse: true });
  baked.name = 'grid:posts';
  root.add(baked);

  // Services: a model each with a status lamp.
  const leds: { mat: THREE.MeshBasicMaterial; zone: string }[] = [];
  const ledGeo = new THREE.SphereGeometry(0.05, 6, 4);
  const BUILD = { pump: tankPump, freezer, charger } as const;
  for (const s of rules.services) {
    const model = BUILD[s.kind](kit.reseed(s.id));
    const mat = new THREE.MeshBasicMaterial({ color: '#c43a2c' });
    const led = new THREE.Mesh(ledGeo, mat);
    led.position.copy(model.userData.led as THREE.Vector3);
    model.add(led);
    // One draw per kind of surface, not one per part (B58: a charger was 6 draws, and as many shadow draws).
    const m = bakeStatic(model, { coarse: true });
    m.name = model.name;
    m.position.set(s.x, ground(s.x, s.z), s.z);
    root.add(m);
    leds.push({ mat, zone: s.zone });
  }

  // Downed poles at line faults (shown while the line is down), and sparks there and at broken substations.
  const poles = rules.lines.map((l) => {
    const pole = downedPole(kit.reseed(l.id));
    const m = bakeStatic(pole, { coarse: true });
    m.name = pole.name;
    m.position.set(l.fault.x, ground(l.fault.x, l.fault.z), l.fault.z);
    m.rotation.y = (l.fault.x * 7 + l.fault.z * 3) % (Math.PI * 2);
    root.add(m);
    return { id: l.id, m };
  });
  const sparkMat = new THREE.SpriteMaterial({
    map: glow,
    color: '#9fd0ff',
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const sparks = [
    ...rules.lines.map((l) => ({ id: l.id, x: l.fault.x, z: l.fault.z, y: 1.3 })),
    ...rules.substations.map((s) => ({ id: s.id, x: s.x, z: s.z - 4, y: 2.2 })),
  ].map((p) => {
    const sp = new THREE.Sprite(sparkMat.clone());
    sp.position.set(p.x, ground(p.x, p.z) + p.y, p.z);
    sp.scale.setScalar(0.8);
    root.add(sp);
    return { ...p, sp };
  });
  // A blue-white hum over every repaired substation.
  const humMat = new THREE.SpriteMaterial({
    map: glow,
    color: '#bfe1ff',
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  });
  const hums = rules.substations.map((s) => {
    const sp = new THREE.Sprite(humMat.clone());
    sp.position.set(s.x, ground(s.x, s.z) + 3, s.z - 4);
    sp.scale.setScalar(7);
    root.add(sp);
    return { id: s.id, sp };
  });

  // Far lights: one emissive point per lit lamp head. Pools: an instanced glow disc on the ground.
  const farMat = new THREE.PointsMaterial({
    map: glow,
    color: '#ffd9a0',
    size: 3.2,
    sizeAttenuation: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const far = new THREE.Points(new THREE.BufferGeometry(), farMat);
  far.name = 'grid:far-lights';
  far.frustumCulled = false;
  root.add(far);
  const lampCount = grid.lamps().length;
  const poolMat = new THREE.MeshBasicMaterial({
    map: glow,
    color: '#ffc77a',
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const poolGeo = new THREE.PlaneGeometry(rules.lamps.radius * 2, rules.lamps.radius * 2).rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampCount));
  pools.name = 'grid:pools';
  pools.frustumCulled = false;
  pools.count = 0;
  root.add(pools);
  // Real point lights on the lamps nearest Rook (half the tier's floodlight spots, at least one).
  // Lights cost every pixel even when dark, so there are none until a zone is first lit; then the
  // lighting recompiles once, at the repair, never at nightfall.
  const near: THREE.PointLight[] = [];
  const nearMax = Math.max(1, Math.floor(preset.floodSpots / 2));
  const growNear = () => {
    while (near.length < nearMax) {
      const l = new THREE.PointLight('#ffcf8a', 0, rules.lamps.radius * 2.2, 1.6);
      root.add(l);
      near.push(l);
    }
  };

  let version = -1,
    on: boolean | null = null,
    t = 0,
    nearWait = 0;
  const heads: THREE.Vector3[] = [];
  const rebuild = () => {
    heads.length = 0;
    for (const l of grid.litLamps()) heads.push(new THREE.Vector3(l.x, ground(l.x, l.z) + HEAD, l.z));
    far.geometry.dispose();
    far.geometry = new THREE.BufferGeometry().setFromPoints(heads);
    const m = new THREE.Matrix4();
    heads.forEach((h, i) => pools.setMatrixAt(i, m.makeTranslation(h.x, h.y - HEAD + 0.06, h.z)));
    pools.instanceMatrix.needsUpdate = true;
    const lit = new Set(
      grid
        .zones()
        .filter((z) => z.lit)
        .map((z) => z.id),
    );
    for (const l of leds) l.mat.color.set(lit.has(l.zone) ? '#4ee06a' : '#c43a2c');
    const subs = new Map(grid.substations().map((s) => [s.id, s]));
    const lines = new Map(grid.lines().map((l) => [l.id, l]));
    for (const p of poles) p.m.visible = !lines.get(p.id)?.up;
    for (const s of sparks) s.sp.visible = subs.has(s.id) ? !subs.get(s.id)?.up : !lines.get(s.id)?.up;
    for (const h of hums) h.sp.visible = !!subs.get(h.id)?.up;
    if (heads.length) growNear();
  };

  return {
    update(dt, focus) {
      t += dt;
      if (grid.version() !== version) {
        version = grid.version();
        rebuild();
        on = null;
      }
      const now = grid.lampsOn();
      if (now !== on) {
        on = now;
        far.visible = pools.visible = now;
        pools.count = now ? heads.length : 0;
        for (const h of hums) (h.sp.material as THREE.SpriteMaterial).opacity = now ? 0.5 : 0.18;
      }
      // Sparks crackle; the hum breathes.
      for (const s of sparks) if (s.sp.visible) (s.sp.material as THREE.SpriteMaterial).opacity = Math.random() < 0.25 ? 0.9 : 0.1;
      const breathe = 0.85 + Math.sin(t * 2.4) * 0.15;
      for (const h of hums) h.sp.scale.setScalar(7 * breathe);
      // Real light on the nearest few lamps (re-picked twice a second).
      if ((nearWait -= dt) > 0) return;
      nearWait = 0.5;
      const pick = on && focus ? [...heads].filter((h) => dist(h, focus) < 60).sort((a, b) => dist(a, focus) - dist(b, focus)) : [];
      near.forEach((l, i) => {
        const h = pick[i];
        l.intensity = h ? 30 : 0;
        if (h) l.position.copy(h).setY(h.y - 0.3);
      });
    },
  };
}

const dist = (a: THREE.Vector3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
