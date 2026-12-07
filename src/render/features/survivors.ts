import * as THREE from 'three';
import { BuildKit, character, type CharacterRig } from '../../assets';
import { bunk } from '../../assets/builders/stations';
import { disposeObject } from '../dispose';
import { addPieceModels } from './base';
import { skinRig, type SkinnedRig } from '../skinnedRig';

/** One figure to draw: where, which way it walks, and the pill over its head (empty: none). */
export interface Figure {
  key: string;
  x: number;
  z: number;
  label: string;
  /** Lying down (asleep or resting in a bunk). */
  down: boolean;
}

const SHIRTS = ['#9a5a3c', '#4e6e8e', '#7a8a4a', '#8a6a9a', '#b08a3a', '#5a8a7a', '#9a4a4a'];
/** Labels show within this distance of the camera's focus. */
const LABEL_RANGE = 40;

interface Live {
  rig: CharacterRig;
  /** The figure drawn as one mesh per kind of surface (B58); the rig still poses it. */
  skin: SkinnedRig;
  el: HTMLElement;
  x: number;
  z: number;
  walk: number;
}

/**
 * Survivors in the world (B40, mockup 18): a figure each, walking to their job, lying down in their
 * bunk, with a pill over their head ("Mara · repairing a wall"). The caller at a distress site too.
 */
export function createSurvivorFx(scene: THREE.Scene, overlay: HTMLElement, groundHeight: (x: number, z: number) => number) {
  addPieceModels({ bunk }); // the bunk's model comes with this chunk (B63: out of startup)
  const kit = new BuildKit('survivors');
  const live = new Map<string, Live>();
  const v = new THREE.Vector3();
  let n = 0;

  const make = (key: string): Live => {
    const rig = character(kit, 'survivor', { shirt: SHIRTS[n++ % SHIRTS.length] ?? '#7C6A55', phase: 0, stride: 0 });
    rig.root.name = `survivor:${key}`;
    rig.root.userData.character = 'survivor';
    const skin = skinRig(rig.root);
    scene.add(rig.root);
    const el = overlay.appendChild(document.createElement('div'));
    el.className = 'll-survivor-tag';
    el.style.cssText =
      'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;padding:5px 12px 5px 22px;border-radius:999px;' +
      'background:rgba(34,38,35,.82);color:#f3efe6;font:600 14px/1.2 Outfit,system-ui,sans-serif;' +
      'background-image:radial-gradient(circle at 11px 50%,#e8761c 4px,transparent 5px)';
    return { rig, skin, el, x: 0, z: 0, walk: 0 };
  };

  /** Walks (legs and arms swing while it moves), faces the way it goes, or lies down. */
  const pose = (l: Live, f: Figure, dt: number) => {
    const dx = f.x - l.x,
      dz = f.z - l.z;
    const moving = Math.hypot(dx, dz) > 0.02;
    if (moving) l.rig.root.rotation.y = Math.atan2(dx, dz);
    [l.x, l.z] = [f.x, f.z];
    l.walk = moving ? l.walk + dt * 7 : 0;
    const s = Math.sin(l.walk) * 0.5;
    l.rig.legs[0].rotation.x = s;
    l.rig.legs[1].rotation.x = -s;
    l.rig.arms[0].rotation.x = -s * 0.6;
    l.rig.arms[1].rotation.x = s * 0.6;
    l.rig.root.position.set(f.x, groundHeight(f.x, f.z) + (f.down ? 0.75 : 0), f.z);
    l.rig.body.rotation.x = f.down ? -Math.PI / 2 : 0;
  };
  /** The pill over its head, when it's near the camera's focus and on screen. */
  const label = (l: Live, f: Figure, camera: THREE.Camera, focus: { x: number; z: number } | null) => {
    const near = !!focus && Math.hypot(f.x - focus.x, f.z - focus.z) < LABEL_RANGE;
    v.set(f.x, groundHeight(f.x, f.z) + (f.down ? 1.3 : 2.25), f.z).project(camera);
    const show = near && !!f.label && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    l.el.style.display = show ? 'block' : 'none';
    if (!show) return;
    if (l.el.textContent !== f.label) l.el.textContent = f.label;
    const sx = (v.x * 0.5 + 0.5) * overlay.clientWidth,
      sy = (-v.y * 0.5 + 0.5) * overlay.clientHeight;
    l.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`;
  };

  return {
    update(list: readonly Figure[], dt: number, camera: THREE.Camera, focus: { x: number; z: number } | null): void {
      const seen = new Set<string>();
      for (const f of list) {
        seen.add(f.key);
        let l = live.get(f.key);
        if (!l) {
          live.set(f.key, (l = make(f.key)));
          [l.x, l.z] = [f.x, f.z];
        }
        pose(l, f, dt);
        label(l, f, camera, focus);
      }
      for (const [key, l] of live)
        if (!seen.has(key)) {
          scene.remove(l.rig.root);
          l.skin.dispose();
          disposeObject(l.rig.root);
          l.el.remove();
          live.delete(key);
        }
    },
  };
}
