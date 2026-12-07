import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BuildKit } from '../assets/kit';
import { moteKind, shaftStrength, createAtmosphere } from './atmosphere';
import { createBeamCone } from './features/beam';
import { applyLook, applySway, LOOK, tagOfName } from './looks';
import { QUALITY_PRESETS } from './quality';
import { addRim, RIM, RIM_STRUCTURE } from './rim';

/** Runs a material's onBeforeCompile on stock shader text and returns what it made. */
function compiled(m: THREE.MeshStandardMaterial): THREE.WebGLProgramParametersWithUniforms {
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader;
}

describe('rim light and material looks (B66)', () => {
  it('rim: one shared uniform, patched once, with its own program key', () => {
    const m = new THREE.MeshStandardMaterial();
    addRim(m);
    addRim(m);
    const s = compiled(m);
    expect(s.uniforms.llRim).toBe(RIM.llRim);
    expect(s.fragmentShader.match(/llEdge =/g)).toHaveLength(1);
    expect(m.customProgramCacheKey()).toContain('|rim');
    // A clone does not carry the patch, so it can take its own (the skinned rig clones kit materials).
    const c = m.clone();
    addRim(c, RIM_STRUCTURE);
    expect(compiled(c).fragmentShader).toContain('llEdge');
  });

  it('kits: characters always get the rim; tags reach the material key and name; emissive glows at night', () => {
    const k = new BuildKit('looks-test');
    const char = k.mat('#808080', { role: 'char' });
    expect(compiled(char).fragmentShader).toContain('llRim');
    const fence = k.mat('#808080', { tag: 'rim' });
    expect(fence).not.toBe(k.mat('#808080'));
    expect(tagOfName(fence.name)).toBe('rim');
    expect(compiled(fence).fragmentShader).toContain('llRim');
    expect(compiled(k.mat('#808080', { tag: 'sway' })).vertexShader).toContain('llWind');
    expect(compiled(k.mat('#808080', { tag: 'wet' })).fragmentShader).toContain('llWet');
    expect(compiled(k.mat('#F2C266', { emissive: '#F0B04A' })).fragmentShader).toContain('totalEmissiveRadiance *= llGlow');
    expect(compiled(k.mat('#808080')).fragmentShader).not.toContain('llGlow');
    expect(tagOfName(k.mat('#808080').name)).toBeUndefined();
  });

  it('tiles rebuilt from the worker get their looks back from the name', () => {
    const m = new THREE.MeshStandardMaterial();
    applyLook(m, tagOfName('#888|world|0.9|0|||0|wet'));
    expect(compiled(m).fragmentShader).toContain('llWet');
    const grass = new THREE.MeshStandardMaterial();
    applySway(grass);
    applySway(grass);
    expect(compiled(grass).vertexShader.match(/llGust =/g)).toHaveLength(1);
  });

  it('every look is neutral at rest, so the day look is unchanged', () => {
    expect(LOOK.llGlow.value).toBe(1);
    expect(LOOK.llWet.value).toBe(0);
  });
});

describe('tier switches (B66)', () => {
  it('Low gets only the rim and the grading; shafts and wet roads are High only', () => {
    const low = QUALITY_PRESETS.low.look;
    expect(low.rim && low.grade).toBe(true);
    expect([low.beam, low.windows, low.mist > 0, low.sway, low.shafts, low.wetRoads, low.motes > 0]).toEqual(Array(7).fill(false));
    for (const t of ['mobile', 'medium'] as const) {
      expect(QUALITY_PRESETS[t].look.shafts).toBe(false);
      expect(QUALITY_PRESETS[t].look.wetRoads).toBe(false);
    }
    expect(QUALITY_PRESETS.high.look.shafts && QUALITY_PRESETS.high.look.wetRoads).toBe(true);
    expect(QUALITY_PRESETS.medium.look.motes).toBeLessThan(QUALITY_PRESETS.high.look.motes);
  });

  it('Low builds no atmosphere at all; Medium builds mist and particles but no shafts', () => {
    const scene = new THREE.Scene();
    const low = createAtmosphere(scene, QUALITY_PRESETS.low.look);
    expect(scene.getObjectByName('atmosphere')?.children).toHaveLength(0);
    low.dispose();
    const med = createAtmosphere(scene, QUALITY_PRESETS.medium.look);
    const root = scene.getObjectByName('atmosphere');
    expect(root?.children.filter((c) => c instanceof THREE.Points)).toHaveLength(1);
    expect(root?.children.filter((c) => c instanceof THREE.Mesh)).toHaveLength(2); // mist layers (High has 4)
    med.dispose();
    expect(scene.getObjectByName('atmosphere')).toBeUndefined();
  });
});

describe('atmosphere (B66)', () => {
  const frame = (hour: number, weather: 'clear' | 'rain' | 'fog' | 'heat', flash = 1) => ({
    hour,
    weather,
    smoke: false,
    focus: new THREE.Vector3(),
    sunDir: new THREE.Vector3(0.5, 0.7, 0.2).normalize(),
    fog: new THREE.Color('#1C2440'),
    flash,
    viewHeight: 720,
    fov: 38,
  });

  it('particles: fireflies on clear nights, leaves by day, embers in smoke, none in rain at night', () => {
    expect(moteKind(0, 'clear', false)).toBe('fireflies');
    expect(moteKind(12, 'clear', false)).toBe('leaves');
    expect(moteKind(12, 'clear', true)).toBe('embers');
    expect(moteKind(12, 'heat', false)).toBe('dust');
    expect(moteKind(0, 'rain', false)).toBe('none');
  });

  it('light shafts at golden hours only, never in rain', () => {
    expect(shaftStrength(12, 'clear')).toBe(0);
    expect(shaftStrength(0, 'clear')).toBe(0);
    expect(shaftStrength(17.6, 'clear')).toBeGreaterThan(0.9);
    expect(shaftStrength(6.6, 'rain')).toBe(0);
  });

  it('mist shows at dawn and on fog days, and is hidden (no draw) otherwise', () => {
    const scene = new THREE.Scene();
    const a = createAtmosphere(scene, QUALITY_PRESETS.high.look);
    a.update(frame(12, 'clear'));
    expect(a.state.mist).toBe(0);
    const mists = (scene.getObjectByName('atmosphere')?.children ?? []).filter((c) => c instanceof THREE.Mesh && !c.visible);
    expect(mists.length).toBeGreaterThanOrEqual(4);
    a.update(frame(5.6, 'clear'));
    expect(a.state.mist).toBeGreaterThan(0.7);
    a.update(frame(12, 'fog'));
    expect(a.state.mist).toBeGreaterThan(0.4);
    a.update(frame(0, 'rain'));
    expect(a.state.mist).toBe(0); // too faint to see: no draws
    a.update(frame(4.5, 'clear'));
    expect(a.state.mist).toBe(0); // the first minutes of dawn, likewise
    a.dispose();
  });

  it('reduced flashing: fireflies hold steady and the flashlight dust slows', () => {
    const scene = new THREE.Scene();
    const a = createAtmosphere(scene, QUALITY_PRESETS.medium.look);
    a.update(frame(0, 'clear'));
    expect(a.state.pulse).toBeGreaterThan(0);
    a.update(frame(0, 'clear', 0.2));
    expect(a.state.pulse).toBe(0);
    a.dispose();

    const beam = createBeamCone();
    const u = (beam.mesh.material as THREE.ShaderMaterial).uniforms;
    const time = (): number => Number(u.uTime?.value);
    beam.update(0.16, 1, 1);
    const normal = time();
    beam.update(0.16, 1, 0.2);
    expect(time() - normal).toBeCloseTo(normal * 0.2);
    expect(u.uDust?.value).toBeLessThan(1);
    beam.update(0, 1, 1);
    expect(beam.mesh.visible).toBe(false); // off: no draw
    beam.dispose();
  });
});
