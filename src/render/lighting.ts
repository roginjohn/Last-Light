import * as THREE from 'three';
import type { QualityPreset } from './quality';

export type LightPresetName = 'day' | 'golden' | 'dusk' | 'night' | 'overcast';

interface LightPreset {
  sky: string;
  ground: string;
  hemi: number;
  sun: string;
  sunIntensity: number;
  /** Direction the sunlight comes FROM (normalised in use). */
  dir: [number, number, number];
  fog: string;
  fogNear: number;
  fogFar: number;
}

/** Values carried over from the approved mockups (mockup 16 = golden). */
export const LIGHT_PRESETS: Readonly<Record<LightPresetName, LightPreset>> = {
  day: {
    sky: '#D7E6F0',
    ground: '#6B5B42',
    hemi: 1.15,
    sun: '#FFF1DC',
    sunIntensity: 3.0,
    dir: [0.55, 1, 0.3],
    fog: '#CFD8D2',
    fogNear: 70,
    fogFar: 170,
  },
  golden: {
    sky: '#F2DCC0',
    ground: '#5E4B38',
    hemi: 1.0,
    sun: '#FFD9A6',
    sunIntensity: 3.1,
    dir: [0.75, 0.62, 0.15],
    fog: '#E9D8BE',
    fogNear: 34,
    fogFar: 95,
  },
  dusk: {
    sky: '#D2B4BE',
    ground: '#5A4A40',
    hemi: 1.05,
    sun: '#FFB27A',
    sunIntensity: 2.9,
    dir: [0.9, 0.38, -0.1],
    fog: '#C8A699',
    fogNear: 40,
    fogFar: 120,
  },
  night: {
    sky: '#3A4C78',
    ground: '#141820',
    hemi: 0.42,
    sun: '#9DB6E8',
    sunIntensity: 0.55,
    dir: [-0.4, 1, 0.5],
    fog: '#1C2440',
    fogNear: 30,
    fogFar: 95,
  },
  overcast: {
    sky: '#A9B4BB',
    ground: '#3F4A44',
    hemi: 1.15,
    sun: '#C9D2D8',
    sunIntensity: 1.1,
    dir: [0.4, 1, 0.3],
    fog: '#8E989C',
    fogNear: 22,
    fogFar: 80,
  },
};

export const isLightPreset = (v: string | null | undefined): v is LightPresetName => !!v && v in LIGHT_PRESETS;

/** Snaps a value to the shadow-map texel grid so shadows don't shimmer as the camera moves. */
export const snapToTexel = (v: number, worldSize: number, mapSize: number): number => {
  const texel = worldSize / mapSize;
  return Math.round(v / texel) * texel;
};

/**
 * Sun + hemisphere fill + fog (BUILD_PLAN.md §5.1). The sun's shadow frustum is refitted around the
 * camera focus every frame, so one shadow map covers exactly what is on screen.
 */
export class SceneLighting {
  private readonly hemi = new THREE.HemisphereLight();
  readonly sun = new THREE.DirectionalLight();
  private preset!: LightPreset;
  private radius = 26;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly quality: QualityPreset,
    name: LightPresetName = 'golden',
  ) {
    this.sun.castShadow = quality.shadows;
    this.sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.apply(name);
  }

  apply(name: LightPresetName): void {
    const L = (this.preset = LIGHT_PRESETS[name]);
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunIntensity;
    this.scene.background = new THREE.Color(L.fog);
    this.scene.fog = new THREE.Fog(L.fog, L.fogNear, L.fogFar);
  }

  /** Fits the shadow camera around `focus`; `viewRadius` should cover the visible ground. */
  update(focus: THREE.Vector3, viewRadius: number): void {
    this.radius = Math.max(8, viewRadius);
    const size = this.radius * 2;
    const x = snapToTexel(focus.x, size, this.quality.shadowMapSize),
      z = snapToTexel(focus.z, size, this.quality.shadowMapSize);
    const [dx, dy, dz] = this.preset.dir;
    const len = Math.hypot(dx, dy, dz);
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + (dx / len) * 60, (dy / len) * 60, z + (dz / len) * 60);
    const cam = this.sun.shadow.camera;
    if (cam.right !== this.radius) {
      Object.assign(cam, { left: -this.radius, right: this.radius, top: this.radius, bottom: -this.radius, near: 1, far: 140 });
      cam.updateProjectionMatrix();
    }
  }
}
