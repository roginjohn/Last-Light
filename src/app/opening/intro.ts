import * as THREE from 'three';
import { BuildKit } from '../../assets/kit';
import { utilityVan } from '../../assets/builders/lot';
import { turn } from '../../world/assemble';
import type { World } from '../../world';
import type { PhotoHost } from '../photo/photoMode';
import { blackAt, ease, INTRO_SECONDS, lightsOutAt, PINEWOOD_INTRO as P, shotAt, SWAP_AT, type CaptionKey } from './beats';

type Stage = Omit<PhotoHost, 'close' | 'hud'>;
type Pt = { x: number; z: number };

/** What the intro shows over the picture this frame (captions, black, the card). */
interface IntroFrame {
  beat: number;
  caption: CaptionKey | null;
  black: number;
  card: boolean;
}

export interface Intro {
  readonly focus: Pt;
  /** Advances the intro by `dt` (only while it's on screen); returns what to draw over it, or null once it's over. */
  frame(dt: number): IntroFrame | null;
  dispose(): void;
}

/** The camera the game had, which the intro settles back into (beat 4) and hands back. */
export interface GameCamera {
  pitch: number;
  yaw: number;
  distance: number;
}

const WARM = new THREE.Color('#ffc46e');
const LAMP = new THREE.Color('#ffd9a0');

/** A soft round glow for windows and lamps, drawn once. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The town's lights: each house's front windows (not boarded) and porch, the shop's front, the street lamps. */
function townLights(world: World, stand: (x: number, z: number) => number): { x: number; y: number; z: number; lamp: boolean }[] {
  const out: { x: number; y: number; z: number; lamp: boolean }[] = [];
  const r = P.town;
  for (const t of world.map.tiles) {
    if (t.maxX < r.minX || t.minX > r.maxX || t.maxZ < r.minZ || t.minZ > r.maxZ) continue;
    for (const p of world.propsOf(t)) {
      if (p.x < r.minX || p.x > r.maxX || p.z < r.minZ || p.z > r.maxZ) continue;
      const num = (k: string, d: number): number => (typeof p.o[k] === 'number' ? (p.o[k] as number) : d);
      const ground = stand(p.x, p.z);
      const add = (dx: number, y: number, dz: number, lamp = false): void => {
        const o = turn(dx, dz, p.rot);
        out.push({ x: p.x + o.x, y: ground + y, z: p.z + o.z, lamp });
      };
      if (p.kind === 'house' && p.o.ruined !== true) {
        const w = num('w', 7),
          d = num('d', 6),
          h = num('h', 3);
        const states = Array.isArray(p.o.windows) ? p.o.windows : [p.o.windows ?? 'clean'];
        [-w * 0.36, w * 0.2].forEach((px, i) => {
          if (states[i % states.length] !== 'boarded') add(px, 0.4 + h * 0.55, d / 2 + 0.15);
        });
        add(num('doorX', -w * 0.18), 2.5, d / 2 + 0.3); // the porch light
      } else if (p.kind === 'shop') {
        const w = num('w', 10),
          d = num('d', 8);
        for (const px of [-w * 0.28, 0, w * 0.28]) add(px, 1.7, d / 2 + 0.15);
      } else if (p.kind === 'lamp-post') add(0, 4.3, 0, true);
    }
  }
  return out;
}

/**
 * The intro (B65), made in the engine on Pinewood: the radio on black; the town lit at dusk, then
 * its lights going out street by street; the Crew 7 van on the bend road; the cabin, where the
 * camera settles into the game's view; the relay mast blinking on the ridge; the first objective
 * card. With motion reduced the shots are still panels. The world is paused throughout.
 */
export function createIntro(stage: Stage, world: World, mast: Pt | null, game: GameCamera, still: () => boolean): Intro {
  const { view } = stage;
  const rig = view.rig;
  const root = new THREE.Group();
  root.name = 'opening-intro';
  view.scene.add(root);
  const texture = glowTexture();
  const disposables: { dispose(): void }[] = [texture];

  // The town's lights, in four groups west to east: they go out that way, the pan following.
  const spots = townLights(world, stage.standAt).sort((a, b) => a.x - b.x);
  const groups: THREE.Sprite[][] = [[], [], [], []];
  const windowMat = new THREE.SpriteMaterial({
    map: texture,
    color: WARM,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const lampMat = windowMat.clone();
  lampMat.color.copy(LAMP);
  disposables.push(windowMat, lampMat);
  const span = Math.max(1, (spots.at(-1)?.x ?? 0) - (spots[0]?.x ?? 0));
  for (const s of spots) {
    const sprite = new THREE.Sprite(s.lamp ? lampMat : windowMat);
    sprite.position.set(s.x, s.y, s.z);
    sprite.scale.setScalar(s.lamp ? 3.4 : 1.9);
    root.add(sprite);
    const g = Math.min(3, Math.floor((((s.x - (spots[0]?.x ?? 0)) / span) * 4) | 0));
    groups[g]?.push(sprite);
  }

  // The Crew 7 van with its lights on, driving the bend road toward the lot.
  const kit = new BuildKit('opening-van');
  const van = utilityVan(kit, 0, 0, 0);
  const lampsMat = windowMat.clone();
  lampsMat.color.set('#fff4dc');
  const tailMat = windowMat.clone();
  tailMat.color.set('#ff3b2f');
  disposables.push(lampsMat, tailMat);
  for (const s of [-0.7, 0.7]) {
    const head = new THREE.Sprite(lampsMat);
    head.position.set(2.6, 0.85, s);
    head.scale.setScalar(1.6);
    const tail = new THREE.Sprite(tailMat);
    tail.position.set(-2.6, 0.9, s * 0.95);
    tail.scale.setScalar(0.7);
    van.add(head, tail);
  }
  van.visible = false;
  root.add(van);
  const road = new THREE.CatmullRomCurve3(P.van.map(([x, z]) => new THREE.Vector3(x, 0, z)));

  // The relay mast's light on the ridge: past the far plane, so a fixed-size blink on the horizon
  // in the mast's direction, drawn over the hills.
  const beaconMat = new THREE.SpriteMaterial({
    map: texture,
    color: '#ff3b2f',
    depthTest: false,
    depthWrite: false,
    fog: false,
    sizeAttenuation: false,
  });
  disposables.push(beaconMat);
  const beacon = new THREE.Sprite(beaconMat);
  beacon.scale.setScalar(0.03);
  beacon.renderOrder = 10;
  beacon.visible = false;
  root.add(beacon);

  const rook = stage.rook() ?? { x: 0, y: stage.standAt(0, 0), z: 0 };
  const toMast = mast ? new THREE.Vector2(mast.x - rook.x, mast.z - rook.z).normalize() : new THREE.Vector2(0, -1);
  {
    const far = 190;
    const bx = rook.x + toMast.x * far,
      bz = rook.z + toMast.y * far;
    beacon.position.set(bx, Math.max(stage.standAt(bx, bz), rook.y) + 26, bz);
  }

  const focus: Pt = { x: P.pan.fromX, z: P.pan.z };
  let t = 0;
  let swapped = false;
  const tangent = new THREE.Vector3();
  const hold = (hour: number): void => {
    view.lighting.hold = hour;
    view.lighting.setHour(view.lighting.hour);
  };
  const place = (x: number, y: number, z: number, pitch: number, yaw: number, distance: number): void => {
    focus.x = x;
    focus.z = z;
    rig.settings.pitch = pitch;
    rig.settings.yaw = yaw;
    rig.distance = distance;
    rig.snapTo(x, z, y);
  };

  return {
    focus,
    frame(dt) {
      t += dt;
      if (t >= INTRO_SECONDS) return null;
      const calm = still();
      const { shot, index, u } = shotAt(t);
      const m = calm ? 0.5 : u; // still panels hold the middle of each shot
      const out = lightsOutAt(t, groups.length, calm);
      groups.forEach((g, i) => g.forEach((s) => (s.visible = i >= out)));
      van.visible = index === 3;
      beacon.visible = index === 5 && (calm || Math.sin(t * 4) > -0.2);
      if (index <= 2) {
        // Radio on black (the town shot's start, so its tiles stream in), then the street at dusk.
        const k = index === 0 ? 0 : ease((t - 5.5) / 14.5);
        const x = calm ? (P.pan.fromX + P.pan.toX) / 2 : P.pan.fromX + (P.pan.toX - P.pan.fromX) * k;
        hold(index === 2 ? P.hours.town + (P.hours.dark - P.hours.town) * (calm ? 1 : u) : P.hours.town);
        place(x, stage.standAt(x, P.pan.z) + 2, P.pan.z, P.pan.pitch, P.pan.yaw, P.pan.distance);
      } else if (index === 3) {
        // The van, chased from behind on its right.
        const a = 0.95 * m;
        const p = road.getPointAt(a);
        road.getTangentAt(a, tangent);
        const y = stage.standAt(p.x, p.z);
        van.position.set(p.x, y, p.z);
        van.rotation.y = Math.atan2(-tangent.z, tangent.x);
        const back = Math.atan2(-tangent.x, -tangent.z) - 0.55;
        hold(P.hours.van);
        place(p.x, y + 1.2, p.z, 17, back, 14);
      } else if (index === 4) {
        // The cabin: a wide look at the lot, settling into the game's own view of Rook.
        const k = calm ? 1 : ease(Math.min(1, u / 0.85));
        hold(P.hours.cabin);
        place(rook.x, rook.y + 0.6, rook.z, 30 + (game.pitch - 30) * k, game.yaw + 0.9 * (1 - k), 30 + (game.distance - 30) * k);
      } else if (index === 5) {
        // The ridge: low behind Rook, looking out the way of the mast.
        const k = calm ? 0 : ease(u);
        const yaw = Math.atan2(-toMast.x, -toMast.y);
        hold(P.hours.mast);
        place(rook.x + toMast.x * 6, rook.y + 3.5, rook.z + toMast.y * 6, 6 + 2 * k, yaw, 12 - 3 * k);
      } else {
        // The card goes up over black; the game's light and camera come back behind it.
        if (t >= SWAP_AT && !swapped) {
          swapped = true;
          view.lighting.hold = null;
          stage.restoreLight();
        }
        if (!swapped) hold(P.hours.mast);
        place(rook.x, rook.y + 0.6, rook.z, game.pitch, game.yaw, game.distance);
      }
      return { beat: shot.beat, caption: shot.caption, black: blackAt(t), card: shot.card === true };
    },
    dispose() {
      view.scene.remove(root);
      van.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mat of mats) (mat as THREE.Material).dispose();
        }
      });
      for (const d of disposables) d.dispose();
    },
  };
}
