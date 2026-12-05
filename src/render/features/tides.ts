import * as THREE from 'three';
import { comfort } from '../comfort';
import { BuildKit } from '../../assets';
import { bridgeCharge, brokenDeck, fireworkBox, loopRadio, pumpkinPile } from '../../assets/builders/tides';
import type { Tides } from '../../sim/tides';

/** Tides further than this from Rook raise no dust. */
const DUST_RANGE = 420;
/** A deck stub left at each bank, metres. */
const STUB = 5;
const SPARKS = ['#ff5a4a', '#ffd24a', '#7ad0ff', '#b6ff7a'];

/** A soft round glow for dust, sparks and the blast. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,.4)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type Shown = { group: THREE.Group; led: THREE.Sprite | null; kind: string; sparks: THREE.Sprite[] };

/**
 * Horde Tides on screen (B47, mockup 29). A tide far off is dust on the horizon (a brown haze over
 * where it walks); near Rook it is its zombies (the sim's bodies). The lures Rook sets down stand
 * where he left them and show they're going (a firework bursting, a radio's blinking light, a car
 * alarm's flashing). A charge blinks on its bridge; a blown bridge is two broken stubs and the
 * blast that made them. Loads in its own chunk with the tides.
 */
export function createTidesFx(scene: THREE.Scene, tides: Tides, ground: (x: number, z: number) => number) {
  const root = new THREE.Group();
  root.name = 'tides';
  scene.add(root);
  const glow = glowTexture();
  const kit = new BuildKit('tides');
  const sprite = (color: string, opacity: number, additive = true, fog = true) =>
    new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        fog,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    );

  // Dust over each tide while it's a far-off crowd.
  const dust = tides.list().map(() => {
    const s = sprite('#7a6650', 0.4, false);
    s.visible = false;
    root.add(s);
    return s;
  });

  // Lures, by serial: a model, a blinking light, firework sparks.
  const shown = new Map<number, Shown>();
  const BUILD = { firework: fireworkBox, radio: loopRadio, pile: pumpkinPile } as const;
  const addLure = (serial: number, kind: string, x: number, z: number) => {
    const group = new THREE.Group();
    group.position.set(x, ground(x, z), z);
    let led: THREE.Sprite | null = null;
    const sparks: THREE.Sprite[] = [];
    if (kind in BUILD) {
      const m = BUILD[kind as keyof typeof BUILD](kit.reseed(`lure-${serial}`));
      group.add(m);
      if (kind === 'radio') {
        led = sprite('#7cff8a', 0.9);
        led.position.copy(m.userData.led as THREE.Vector3);
        led.scale.setScalar(0.25);
        group.add(led);
      }
    }
    if (kind === 'alarm') {
      led = sprite('#ffb347', 0.9);
      led.position.set(0, 1.1, 0);
      led.scale.setScalar(3);
      group.add(led);
    }
    if (kind === 'firework')
      for (let i = 0; i < 6; i++) {
        const s = sprite(SPARKS[i % SPARKS.length] ?? '#ffd24a', 0, true, false);
        s.scale.setScalar(6);
        group.add(s);
        sparks.push(s);
      }
    root.add(group);
    shown.set(serial, { group, led, kind, sparks });
  };
  const dropLure = (serial: number) => {
    const s = shown.get(serial);
    if (!s) return;
    root.remove(s.group);
    shown.delete(serial);
  };

  // The charge while it burns, and blown bridges' stubs (the deck itself is the water's mesh: hidden).
  const charge = bridgeCharge(kit.reseed('charge'));
  const chargeLed = sprite('#ff3b2f', 0.9);
  chargeLed.position.copy(charge.userData.led as THREE.Vector3);
  chargeLed.scale.setScalar(0.35);
  charge.add(chargeLed);
  charge.visible = false;
  root.add(charge);
  const stubs = new Map<string, THREE.Group>();
  const showBlown = (id: string, blown: boolean) => {
    const deck = scene.getObjectByName(`pier:${id}`);
    if (deck) deck.visible = !blown;
    const b = tides.bridges().find((x) => x.id === id);
    let s = stubs.get(id);
    if (blown && !s && b) {
      const group = new THREE.Group();
      b.ends.forEach((end, i) => {
        const stub = brokenDeck(kit.reseed(`${id}-${i}`), b.width, STUB);
        stub.position.set(end.x, 0.09, end.z);
        stub.rotation.y = Math.atan2(b.x - end.x, b.z - end.z);
        group.add(stub);
      });
      root.add(group);
      stubs.set(id, group);
      s = group;
    }
    if (s) s.visible = blown;
  };

  // The blast: a flash and a column of smoke, for a couple of seconds.
  const flash = sprite('#ffcf7a', 0, true, false);
  const smoke = sprite('#4a4440', 0, false);
  root.add(flash, smoke);
  let blastT = -1;

  let t = 0,
    version = -1;
  return {
    blast(x: number, z: number) {
      flash.position.set(x, ground(x, z) + 3, z);
      smoke.position.set(x, ground(x, z) + 6, z);
      blastT = 0;
    },
    update(dt: number, focus: { x: number; z: number } | null) {
      t += dt;
      // Lures: in step with the sim's.
      if (tides.version() !== version) {
        version = tides.version();
        const live = new Set<number>();
        for (const l of tides.lures()) {
          if (l.kind === 'horn') continue;
          live.add(l.serial);
          if (!shown.has(l.serial)) addLure(l.serial, l.kind, l.x, l.z);
        }
        for (const s of [...shown.keys()]) if (!live.has(s)) dropLure(s);
        for (const b of tides.bridges()) showBlown(b.id, tides.blown(b.id));
      }
      for (const s of shown.values()) {
        if (s.led) (s.led.material as THREE.SpriteMaterial).opacity = Math.sin(t * (s.kind === 'alarm' ? 9 : 3)) > 0 ? 0.95 : 0.1;
        s.sparks.forEach((sp, i) => {
          const phase = (t * 0.9 + i / s.sparks.length) % 1;
          sp.position.set(Math.sin(i * 2.1) * 4 * phase, 4 + phase * 18, Math.cos(i * 1.7) * 4 * phase);
          (sp.material as THREE.SpriteMaterial).opacity = phase > 0.55 ? (1 - phase) * 2 : 0;
        });
      }
      // The charge on its bridge, blinking faster as the fuse burns down.
      const armed = tides.work.armed();
      charge.visible = !!armed;
      if (armed) {
        const b = tides.bridges().find((x) => x.id === armed.bridge);
        if (b) charge.position.set(b.x, 0.15, b.z);
        (chargeLed.material as THREE.SpriteMaterial).opacity = Math.sin(t * (24 / Math.max(1, armed.left))) > 0 ? 1 : 0.1;
      }
      // Dust over far tides (near ones are bodies).
      tides.list().forEach((tide, i) => {
        const s = dust[i];
        if (!s) return;
        const d = focus ? Math.hypot(tide.x - focus.x, tide.z - focus.z) : Infinity;
        s.visible = tide.size > 0 && !tide.members.length && d < DUST_RANGE;
        if (!s.visible) return;
        const k = 18 + tide.size / 8;
        s.scale.set(k * 2.2, k * 0.6, 1);
        s.position.set(tide.x, ground(tide.x, tide.z) + k * 0.25, tide.z);
        (s.material as THREE.SpriteMaterial).opacity = 0.32 + Math.sin(t * 0.7 + i) * 0.05;
      });
      if (blastT >= 0) {
        blastT += dt;
        const k = Math.min(1, blastT / 2.5);
        (flash.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - k * 3) * comfort.flash;
        flash.scale.setScalar(10 + k * 20);
        (smoke.material as THREE.SpriteMaterial).opacity = 0.7 * (1 - k);
        smoke.scale.setScalar(8 + k * 18);
        smoke.position.y += dt * 2;
        if (k >= 1) blastT = -1;
      }
    },
  };
}
