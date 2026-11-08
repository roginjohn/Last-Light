import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit } from '../assets';
import { solid } from '../assets/kit';
import { CollisionWorld } from '../sim/collision';
import { extractColliders } from './colliders';
import { buildStreet } from './scenes/street';

describe('collider extraction', () => {
  it('turns local footprints into world boxes, following position, yaw and offsets', () => {
    const root = new THREE.Group();
    const parent = new THREE.Group();
    parent.position.set(10, 0, 0);
    parent.rotation.y = Math.PI / 2;
    root.add(parent);
    const o = solid(new THREE.Object3D(), 2, 0.5, 1, 0);
    o.position.set(0, 0, 3);
    parent.add(o);
    const [box] = extractColliders(root);
    // Local (0,0,3) + offset (1,0,0), rotated 90° about y, then moved to x = 10.
    expect(box?.x).toBeCloseTo(13);
    expect(box?.z).toBeCloseTo(-1);
    expect(box?.rot).toBeCloseTo(Math.PI / 2);
    expect([box?.hw, box?.hd]).toEqual([2, 0.5]);
  });

  it('the mockup-16 street blocks houses, cars and fences but leaves the road open', () => {
    const boxes = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));
    expect(boxes.length).toBeGreaterThan(30);
    const w = new CollisionWorld();
    w.addBoxes(boxes);
    const out = { x: 0, z: 0 };
    const blocked = (x: number, z: number) => w.resolve(x, z, 0.3, out);
    expect(blocked(-11, -11.5)).toBe(true); // inside the first house
    expect(blocked(25, -10)).toBe(true); // inside the shop
    expect(blocked(-3, -1.4)).toBe(true); // the red car on the road
    expect(blocked(-6, 6.4)).toBe(true); // the fence across the road
    expect(blocked(0, 2.2)).toBe(false); // open road where Rook starts
    expect(blocked(20, 0)).toBe(false); // open road further along
  });
});
