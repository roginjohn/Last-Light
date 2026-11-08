import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { attachItem, BuildKit, character, crowbar, JOINT_NAMES, rigJoints } from '../../assets';
import { ZOMBIE_ACTIONS, ZOMBIE_CLIPS, ZOMBIE_IDLE, ZOMBIE_LOCOMOTION } from '../../assets/clips/zombie';
import { applyPose, captureRest, createPose, sampleClip } from '../anim/pose';
import { HeroCrowd } from './heroes';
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
    expect(bake.clips.map((c) => c.firstRow)).toEqual([0, 48, 69, 165, 192, 213]); // appended clips never move existing rows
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

describe('bake stays in sync with the clips (B07)', () => {
  it('every baked frame equals the clip evaluated through the scene graph', () => {
    const rig = crowdRig();
    const rest = captureRest(rig);
    const bake = bakeClips(rig, ZOMBIE_CLIPS);
    const pose = createPose();
    bake.clips.forEach((layout, ci) => {
      for (const f of [0, Math.floor(layout.frames / 3), layout.frames - 1]) {
        applyPose(rig, rest, sampleClip(ZOMBIE_CLIPS[ci]!, f / layout.frames, pose));
        rig.root.updateMatrixWorld(true);
        rigJoints(rig).forEach((joint, ji) => {
          const e = joint.matrixWorld.elements;
          const base = ((layout.firstRow + f) * bake.width + ji * 3) * 4;
          for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) expect(bake.data[base + r * 4 + c]).toBeCloseTo(e[c * 4 + r]!, 5);
        });
      }
    });
  });
});

describe('HeroCrowd: CPU-posed zombies near the player (B07)', () => {
  const cam = () => {
    const c = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
    c.position.set(0, 30, 30);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    return c;
  };
  const make = (maxHeroes = 2) => {
    const rig = crowdRig();
    const batch = new CrowdBatch(crowdGeometry(rig, MARKER), bakeClips(rig, ZOMBIE_CLIPS), 16, false, maxHeroes);
    const focus = { x: 0, z: 0 };
    const crowd = new HeroCrowd(batch, rig, {
      maxHeroes,
      radius: 10,
      focus: () => focus,
      speedOf: () => 0.42,
      locomotion: ZOMBIE_LOCOMOTION,
      actions: ZOMBIE_ACTIONS,
    });
    return { batch, crowd, focus };
  };
  const params = { clip: 0, speed: 0.42, tints: [] };

  it('promotes the nearest instances inside the radius, up to the limit', () => {
    const { crowd, batch } = make(2);
    const near = [1, 2, 3].map((eid, i) => {
      const h = crowd.add(eid, params);
      crowd.setTransform(h, i + 1, 0, 0, 0); // 1, 2 and 3 m away
      return h;
    });
    const far = crowd.add(9, params);
    crowd.setTransform(far, 40, 0, 0, 0);
    crowd.flush(cam(), 1);
    expect(crowd.heroCount).toBe(2);
    const anim = batch.object.geometry.getAttribute('aAnim');
    const rows = Array.from({ length: batch.object.count }, (_, i) => anim.getX(i));
    // Two instances read hero rows (fixed single frame), the rest read baked clip rows.
    expect(rows.filter((_, i) => anim.getY(i) === 1)).toHaveLength(2);
    expect(near).toHaveLength(3);
  });

  it('hands the walk phase over on demotion, so going back to the crowd does not pop', () => {
    const { crowd, batch, focus } = make(1);
    const h = crowd.add(1, params);
    crowd.setTransform(h, 2, 0, 0, 0);
    for (let t = 1; t < 2; t += 0.05) crowd.flush(cam(), t);
    expect(crowd.heroCount).toBe(1);
    focus.x = 100; // player walks away
    crowd.flush(cam(), 2);
    expect(crowd.heroCount).toBe(0);
    // The baked loop continues from where the hero animator was.
    const u = batch.phaseOf(h, 2);
    crowd.flush(cam(), 2.5);
    const expected = (u + (0.5 * (0.42 / 0.81)) / 1.6) % 1; // rate × time / duration
    expect(batch.phaseOf(h, 2.5)).toBeCloseTo(expected, 3);
  });

  it('plays actions on heroes only', () => {
    const { crowd } = make(1);
    const h = crowd.add(7, params);
    crowd.setTransform(h, 1, 0, 0, 0);
    crowd.flush(cam(), 1);
    expect(crowd.playOn(7, 'zombie-claw')).toBe(true);
    expect(crowd.playOn(8, 'zombie-claw')).toBe(false);
  });
});

describe('item attachment (B07)', () => {
  it('attaches held items to the weapon-hand socket', () => {
    const k = new BuildKit('items');
    const bare = character(k, 'rook', { weapon: false });
    expect(bare.forearms[1].getObjectByName('crowbar')).toBeUndefined();
    const bar = attachItem(bare, 'weaponHand', crowbar(k));
    expect(bar.parent).toBe(bare.forearms[1]);
    const armed = character(new BuildKit('items'), 'rook');
    expect(armed.forearms[1].getObjectByName('crowbar')).toBeDefined(); // default build keeps it (look-dev golden)
  });
});

describe('ambient occlusion safety (B09 fix)', () => {
  it('crowd, particle and decal meshes sit out the AO pass (it cannot run their shaders)', async () => {
    const { ParticlePool } = await import('../vfx/particles');
    const { DecalPool } = await import('../vfx/decals');
    const rig = crowdRig();
    expect(new CrowdBatch(crowdGeometry(rig, MARKER), bakeClips(rig, ZOMBIE_CLIPS), 4, false).object.userData.noAO).toBe(true);
    expect(new ParticlePool(4, () => 0).mesh.userData.noAO).toBe(true);
    expect(new DecalPool(4, () => 0).mesh.userData.noAO).toBe(true);
  });
});
