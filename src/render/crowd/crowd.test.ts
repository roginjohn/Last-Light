import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit, character, JOINT_NAMES, rigJoints } from '../../assets';
import { ZOMBIE_CLIPS, ZOMBIE_IDLE } from '../../assets/clips/zombie';
import { countTriangles } from '../staticBatch';
import { bakeClips, crowdGeometry } from './bake';
import { CrowdBatch } from './batch';

const MARKER = '#ffffff';
const crowdRig = (kind: 'walker' | 'brute' = 'walker') =>
  character(new BuildKit('t'), kind, { lod: 'crowd', shirt: MARKER, phase: 0, stride: 0 });

/** Applies a baked row to geometry the way the shader does, returning the posed bounding box. */
function posedBox(geo: THREE.BufferGeometry, data: Float32Array, width: number, row: number): THREE.Box3 {
  const pos = geo.getAttribute('position'),
    joint = geo.getAttribute('aJoint');
  const box = new THREE.Box3(),
    v = new THREE.Vector3(),
    m = new THREE.Matrix4();
  for (let i = 0; i < pos.count; i++) {
    const base = (row * width + joint.getX(i) * 3) * 4;
    const e = Array.from(data.subarray(base, base + 12));
    m.set(e[0]!, e[1]!, e[2]!, e[3]!, e[4]!, e[5]!, e[6]!, e[7]!, e[8]!, e[9]!, e[10]!, e[11]!, 0, 0, 0, 1);
    box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m));
  }
  return box;
}

describe('crowd LOD character', () => {
  it('is cheap enough for 300 on screen', () => {
    for (const kind of ['walker', 'runner', 'brute'] as const) {
      const rig = character(new BuildKit(1), kind, { lod: 'crowd' });
      expect(countTriangles(rig.root), kind).toBeLessThanOrEqual(200);
    }
  });

  it('has every joint, and hero builds keep their face details', () => {
    const rig = crowdRig();
    expect(rigJoints(rig)).toHaveLength(JOINT_NAMES.length);
    expect(new Set(rigJoints(rig)).size).toBe(JOINT_NAMES.length);
    expect(countTriangles(character(new BuildKit(1), 'walker').root)).toBeGreaterThan(1500);
  });
});

describe('animation bake', () => {
  it('lays out every clip in one texture without NaN', () => {
    const bake = bakeClips(crowdRig(), ZOMBIE_CLIPS, 30);
    expect(bake.width).toBe(JOINT_NAMES.length * 3);
    expect(bake.height).toBe(ZOMBIE_CLIPS.reduce((n, c) => n + Math.round(c.duration * 30), 0));
    expect(bake.clips.map((c) => c.firstRow)).toEqual([0, 48, 69]);
    expect(bake.data.every(Number.isFinite)).toBe(true);
  });

  it('leaves the rig in its rest pose', () => {
    const rig = crowdRig();
    const before = rigJoints(rig).map((j) => [j.rotation.x, j.rotation.y, j.rotation.z, j.position.y]);
    bakeClips(rig, ZOMBIE_CLIPS);
    expect(rigJoints(rig).map((j) => [j.rotation.x, j.rotation.y, j.rotation.z, j.position.y])).toEqual(before);
  });

  it('reconstructs the character: baked joints × joint-space geometry ≈ the built model', () => {
    const rig = crowdRig('brute');
    rig.root.updateMatrixWorld(true);
    const original = new THREE.Box3().setFromObject(rig.root);
    const still = { ...ZOMBIE_IDLE, id: 'still', tracks: {} };
    const bake = bakeClips(rig, [still]);
    const posed = posedBox(crowdGeometry(rig, MARKER), bake.data, bake.width, 0);
    expect(posed.min.distanceTo(original.min)).toBeLessThan(1e-4);
    expect(posed.max.distanceTo(original.max)).toBeLessThan(1e-4);
  });

  it('the walk cycle actually moves the legs and keeps feet near the ground', () => {
    const rig = crowdRig();
    const bake = bakeClips(rig, ZOMBIE_CLIPS);
    const geo = crowdGeometry(rig, MARKER);
    const a = posedBox(geo, bake.data, bake.width, 0),
      b = posedBox(geo, bake.data, bake.width, 12);
    expect(a.equals(b)).toBe(false);
    for (let f = 0; f < 48; f += 4) expect(Math.abs(posedBox(geo, bake.data, bake.width, f).min.y)).toBeLessThan(0.12);
  });
});

describe('crowd geometry', () => {
  it('stores a joint index on every vertex and marks tinted parts', () => {
    const geo = crowdGeometry(crowdRig(), MARKER);
    const joint = geo.getAttribute('aJoint'),
      tint = geo.getAttribute('aTintMask');
    let tinted = 0;
    for (let i = 0; i < joint.count; i++) {
      expect(joint.getX(i)).toBeGreaterThanOrEqual(0);
      expect(joint.getX(i)).toBeLessThan(JOINT_NAMES.length);
      tinted += tint.getX(i);
    }
    expect(tinted).toBeGreaterThan(0);
    expect(tinted).toBeLessThan(joint.count);
  });
});

describe('CrowdBatch', () => {
  const make = () => {
    const rig = crowdRig();
    return new CrowdBatch(crowdGeometry(rig, MARKER), bakeClips(rig, ZOMBIE_CLIPS), 8, false);
  };
  const camera = () => {
    const c = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    c.position.set(0, 10, 10);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    return c;
  };
  const params = { clip: 0, speed: 0.42, tints: ['#ff0000'] };

  it('draws only instances inside the view', () => {
    const b = make();
    const near = b.add(1, params),
      far = b.add(2, params);
    b.setTransform(near, 0, 0, 0, 0);
    b.setTransform(far, 0, 0, 80, 0); // behind the camera
    b.flush(camera(), 0);
    expect(b.stats).toEqual({ instances: 2, visible: 1 });
    expect(b.object.count).toBe(1);
  });

  it('reuses handles after removal and refuses to overfill', () => {
    const b = make();
    const handles = Array.from({ length: 8 }, (_, i) => b.add(i, params));
    expect(() => b.add(99, params)).toThrow(/full/);
    b.remove(handles[3]!);
    b.remove(handles[3]!); // twice is harmless
    expect(b.stats.instances).toBe(7);
    expect(handles).toContain(b.add(100, params));
  });

  it('scales the walk rate to the ground speed and picks a stable tint', () => {
    const b = make();
    b.setTransform(b.add(5, { clip: 0, speed: 0.81, tints: ['#ff0000', '#00ff00'] }), 0, 0, 0, 0);
    b.flush(camera(), 0);
    const anim = b.object.geometry.getAttribute('aAnim');
    expect(anim.getW(0)).toBeCloseTo(48 / 1.6); // clip speed 0.81 m/s → rate 1 → 30 fps
    const tint = b.object.geometry.getAttribute('aTint');
    expect([tint.getX(0), tint.getY(0)].sort()).toEqual([0, 1]);
  });
});
