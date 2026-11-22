import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit, enterableHouse } from '../../assets';
import { extractColliders } from '../colliders';
import { patchDither } from '../dither';
import { bakeStatic } from '../staticBatch';
import { Cutaways, roofOf, under } from './cutaway';

const inside = (b: { x: number; z: number; hw: number; hd: number; rot: number }, x: number, z: number, pad: number) => {
  const dx = x - b.x,
    dz = z - b.z,
    c = Math.cos(b.rot),
    s = Math.sin(b.rot);
  return Math.abs(c * dx - s * dz) <= b.hw + pad && Math.abs(s * dx + c * dz) <= b.hd + pad;
};

describe('enterable houses (B30)', () => {
  const house = () => enterableHouse(new BuildKit('t'), 10, 20, 0, { w: 8, d: 6, doorX: 0.5, porch: true });

  it('walls are colliders but the door is a gap: Rook (0.35 m) walks in, not through a wall', () => {
    const boxes = extractColliders(house());
    const blocked = (x: number, z: number) => boxes.some((b) => inside(b, x, z, 0.35));
    expect(blocked(10.5, 23)).toBe(false); // the doorway
    expect(blocked(10.5, 21.5)).toBe(false); // just inside
    expect(blocked(12.5, 23)).toBe(true); // the front wall beside the door
    expect(blocked(10, 17)).toBe(true); // the back wall
    expect(blocked(6, 20)).toBe(true); // a side wall
  });

  it('the roof bakes into its own named batch with the footprint; the rest batches as usual', () => {
    const baked = bakeStatic(house(), { coarse: true });
    const roofs = baked.children.filter((m) => roofOf(m));
    expect(roofs.length).toBeGreaterThan(0);
    const first = roofs[0];
    const r = first ? roofOf(first) : null;
    if (!r) throw new Error('no roof');
    expect(r.x).toBeCloseTo(10, 1);
    expect(r.z).toBeCloseTo(20, 1);
    expect(r.hw).toBeCloseTo(4, 1);
    expect(under(r, 10, 20)).toBe(true);
    expect(under(r, 10, 24)).toBe(false); // the porch is outside
    expect(baked.children.some((m) => !roofOf(m))).toBe(true);
  });

  it('cut-away hides the roof Rook is under and shows it again when he leaves', () => {
    const tile = bakeStatic(house(), { coarse: true });
    const c = new Cutaways();
    c.rescan([tile]);
    const roofs = tile.children.filter((m) => roofOf(m));
    c.update(10, 20);
    expect(c.count).toBe(1);
    expect(roofs.every((m) => !m.visible)).toBe(true);
    c.update(10, 30);
    expect(c.count).toBe(0);
    expect(roofs.every((m) => m.visible)).toBe(true);
  });
});

describe('wall dither (B30)', () => {
  it('patches a standard shader: world position out of the vertex stage, the see-through test first in the fragment', () => {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
    patchDither(shader);
    expect(shader.vertexShader).toContain('vDitherWorld = (modelMatrix * ditherW).xyz;');
    expect(shader.vertexShader).toContain('instanceMatrix * ditherW');
    expect(shader.fragmentShader).toMatch(/void main\(\) \{\s*\{\s*vec3 toT = uDitherTarget - cameraPosition;/);
    expect(shader.fragmentShader).toContain('discard');
    expect(shader.uniforms.uDitherTarget).toBeDefined();
  });
});
