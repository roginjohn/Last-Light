import * as THREE from 'three';
import { comfort } from '../comfort';
import { BuildKit } from '../../assets';
import { forge, rangedModel, thrownModel } from '../../assets/builders/arsenal';
import type { Arsenal, Patch } from '../../sim/arsenal';
import type { Simulation } from '../../sim/simulation';
import { addPieceModels } from './base';
import { setRangedModels } from './player';

const MAX_SHOTS = 64;
const FLAMES = 6;
const MAX_PATCHES = 6;
/** Height shots fly at (about chest height). */
const SHOT_Y = 1.1;

/** A streak per projectile kind: its colour, length and thickness (metres). */
const STREAK: Record<string, [string, number, number]> = {
  slingshot: ['#8a877f', 0.12, 0.08],
  bow: ['#7a5a36', 0.75, 0.025],
  crossbow: ['#5a5f63', 0.5, 0.035],
};
const BULLET: [string, number, number] = ['#ffe08a', 2.2, 0.03];

function glow(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }
  return new THREE.CanvasTexture(c);
}

/**
 * The combat toolkit on screen (B50): a streak per projectile (an arrow, a bolt, a pebble, a tracer
 * for rounds), a muzzle flash, throwables arcing through the air (a pipe bomb lies blinking on its
 * fuse), a molotov's flames, a firecracker's sparks and a blast's flash and smoke. Also gives the
 * base its forge and Rook his ranged weapons. Loads in its own chunk with the arsenal.
 */
export function createArsenalFx(sim: Simulation, scene: THREE.Scene, arsenal: Arsenal, ground: (x: number, z: number) => number) {
  const kit = new BuildKit('arsenal');
  addPieceModels({ forge: (k, depth) => forge(k, depth) });
  setRangedModels(sim, (id) => rangedModel(kit, id));
  const root = new THREE.Group();
  root.name = 'arsenal';
  scene.add(root);
  const tex = glow();
  // Every glow sprite, hidden while it's faded out: a sprite at opacity 0 still costs a draw (B58:
  // these 15 were drawn every frame).
  const sprites: THREE.Sprite[] = [];
  const sprite = (color: string, additive = true) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );
    s.visible = false;
    root.add(s);
    sprites.push(s);
    return s;
  };

  // Projectiles: one instanced unit box, stretched and coloured per shot.
  const shots = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), MAX_SHOTS);
  shots.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHOTS * 3), 3);
  shots.frustumCulled = false;
  shots.count = 0;
  shots.name = 'arsenal:shots';
  root.add(shots);
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    pos = new THREE.Vector3(),
    scl = new THREE.Vector3(),
    col = new THREE.Color(),
    up = new THREE.Vector3(0, 0, 1),
    dir = new THREE.Vector3();

  // Muzzle flashes (guns) and blasts (pipe bombs).
  const muzzle = sprite('#ffd27a');
  let muzzleT = -1;
  const blasts = [0, 1, 2].map(() => ({ flash: sprite('#ffb05a'), smoke: sprite('#3e3a36', false), t: -1, r: 5 }));

  // Throwables in the air.
  const flying = new Map<number, THREE.Object3D>();
  // Fire and sparks.
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, depthWrite: false });
  const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.3, 1, 6).translate(0, 0.5, 0), flameMat, MAX_PATCHES * FLAMES);
  flames.frustumCulled = false;
  flames.count = 0;
  flames.name = 'arsenal:flames';
  root.add(flames);
  const sparks = Array.from({ length: 8 }, () => sprite('#ffe27a'));

  let t = 0;

  // Streaks: drawn where the sim has them (a stopped one shows one last frame).
  const drawShots = () => {
    let n = 0;
    for (const p of arsenal.projectiles()) {
      if (n >= MAX_SHOTS) break;
      const [color, len, w] = STREAK[p.weapon] ?? BULLET;
      const l = Math.min(len, Math.hypot(p.x - p.x0, p.z - p.z0));
      q.setFromUnitVectors(up, dir.set(p.dx, 0, p.dz).normalize());
      pos.set(p.x - p.dx * l * 0.5, ground(p.x, p.z) + SHOT_Y, p.z - p.dz * l * 0.5);
      scl.set(w, w, Math.max(0.05, l));
      shots.setMatrixAt(n, m.compose(pos, q, scl));
      shots.setColorAt(n++, col.set(color));
    }
    shots.count = n;
    shots.instanceMatrix.needsUpdate = true;
    if (shots.instanceColor) shots.instanceColor.needsUpdate = true;
  };

  const drawMuzzle = (dt: number) => {
    if (muzzleT < 0) {
      muzzle.material.opacity = 0;
      return;
    }
    muzzleT += dt;
    muzzle.material.opacity = Math.max(0, 1 - muzzleT / 0.08) * comfort.flash;
    muzzle.scale.setScalar(0.9);
    if (muzzleT > 0.08) muzzleT = -1;
  };

  // Throwables: up and over in an arc; a pipe bomb lies on its fuse, blinking.
  const drawThrown = () => {
    const live = new Set<number>();
    for (const th of arsenal.thrown()) {
      live.add(th.id);
      let o = flying.get(th.id);
      if (!o) {
        o = thrownModel(kit, th.item);
        root.add(o);
        flying.set(th.id, o);
      }
      const u = Math.min(1, th.t / th.flight);
      const x = th.x0 + (th.x - th.x0) * u,
        z = th.z0 + (th.z - th.z0) * u;
      const h = Math.hypot(th.x - th.x0, th.z - th.z0) * 0.3;
      o.position.set(x, ground(x, z) + 0.1 + (1 - u) * 1.3 + 4 * h * u * (1 - u), z);
      o.rotation.set(u * 9, 0, u * 5);
      if (u >= 1) o.visible = Math.sin(t * 18) > -0.3;
    }
    for (const [id, o] of flying)
      if (!live.has(id)) {
        o.removeFromParent();
        flying.delete(id);
      }
  };

  // Fire patches: flickering flames; firecrackers: sparks.
  const drawFlames = (p: Patch, f: number) => {
    for (let i = 0; i < FLAMES && f < MAX_PATCHES * FLAMES; i++) {
      const a = (i / FLAMES) * Math.PI * 2 + p.id;
      const r = p.radius * (i === 0 ? 0 : 0.6);
      const x = p.x + Math.cos(a) * r,
        z = p.z + Math.sin(a) * r;
      const k = Math.min(1, p.left / 1.5) * (0.7 + 0.3 * Math.sin(t * 14 + i * 2.3));
      pos.set(x, ground(x, z), z);
      scl.set(1, 0.6 + k * 0.9, 1);
      flames.setMatrixAt(f++, m.compose(pos, q.identity(), scl));
    }
    return f;
  };
  const drawPatches = () => {
    let f = 0;
    const free = [...sparks];
    for (const p of arsenal.patches()) {
      if (p.kind === 'fire') {
        f = drawFlames(p, f);
        continue;
      }
      for (const [i, sp] of free.splice(0, 4).entries()) {
        const phase = (t * 3 + i / 4) % 1;
        sp.position.set(p.x + Math.sin(i * 2.4 + t * 7) * 0.4, ground(p.x, p.z) + 0.2 + phase * 0.8, p.z + Math.cos(i * 1.9 + t * 5) * 0.4);
        sp.scale.setScalar(0.35);
        sp.material.opacity = Math.sin(t * 30 + i) > 0 ? 1 : 0.2;
      }
    }
    flames.count = f;
    flames.instanceMatrix.needsUpdate = true;
    for (const sp of free) sp.material.opacity = 0;
  };

  const drawBlasts = (dt: number) => {
    for (const b of blasts) {
      if (b.t < 0) continue;
      b.t += dt;
      const k = Math.min(1, b.t / 2);
      b.flash.material.opacity = Math.max(0, 1 - k * 4) * comfort.flash;
      b.flash.scale.setScalar(b.r * (1.2 + k * 2));
      b.smoke.material.opacity = 0.6 * (1 - k);
      b.smoke.scale.setScalar(b.r * (0.8 + k * 1.5));
      b.smoke.position.y += dt * 1.5;
      if (k >= 1) b.t = -1;
    }
  };

  return {
    /** A shot went off at (x, z) toward (dx, dz): a flash at the muzzle for guns. */
    fired(x: number, z: number, dx: number, dz: number, gun: boolean) {
      if (!gun) return;
      muzzle.position.set(x + dx * 0.9, ground(x, z) + SHOT_Y + 0.15, z + dz * 0.9);
      muzzleT = 0;
    },
    blast(x: number, z: number, radius: number) {
      // The oldest of the three takes the new blast.
      const b = blasts.reduce((a, c) => (c.t < 0 || (a.t >= 0 && c.t > a.t) ? c : a));
      b.flash.position.set(x, ground(x, z) + 1.5, z);
      b.smoke.position.set(x, ground(x, z) + 2, z);
      b.r = radius;
      b.t = 0;
    },
    update(dt: number) {
      t += dt;
      drawShots();
      drawMuzzle(dt);
      drawThrown();
      drawPatches();
      drawBlasts(dt);
      for (const s of sprites) s.visible = s.material.opacity > 0.001;
    },
  };
}
