import * as THREE from 'three';
import { gradeAt, newGrade, nightness, type GradeWeather } from './grade';
import { LOOK } from './looks';
import type { QualityPreset } from './quality';
import { RIM } from './rim';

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
  // The moon (B66): a cooler, stronger key from lower in the sky (longer shadows, lit fence tops and
  // paths), over a slightly darker fill, so the night keeps its dark but things separate.
  night: {
    sky: '#36486F',
    ground: '#12161E',
    hemi: 0.4,
    sun: '#A9C3F2',
    sunIntensity: 0.95,
    dir: [-0.55, 0.85, 0.6],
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

/** A preset resolved to numbers, so presets can be blended (B12) without allocating. */
export interface MixedLight {
  sky: THREE.Color;
  ground: THREE.Color;
  hemi: number;
  sun: THREE.Color;
  sunIntensity: number;
  dir: THREE.Vector3;
  fog: THREE.Color;
  fogNear: number;
  fogFar: number;
}

export const newMixedLight = (): MixedLight => ({
  sky: new THREE.Color(),
  ground: new THREE.Color(),
  hemi: 0,
  sun: new THREE.Color(),
  sunIntensity: 0,
  dir: new THREE.Vector3(),
  fog: new THREE.Color(),
  fogNear: 0,
  fogFar: 0,
});

const RESOLVED = Object.fromEntries(
  Object.entries(LIGHT_PRESETS).map(([k, p]) => {
    const m = newMixedLight();
    m.sky.set(p.sky);
    m.ground.set(p.ground);
    m.sun.set(p.sun);
    m.fog.set(p.fog);
    Object.assign(m, { hemi: p.hemi, sunIntensity: p.sunIntensity, fogNear: p.fogNear, fogFar: p.fogFar });
    m.dir.set(...p.dir).normalize();
    return [k, m];
  }),
) as Record<LightPresetName, MixedLight>;

/** Blends two presets into `out` (colors in linear space, sun direction re-normalised). */
export function blendLight(a: LightPresetName, b: LightPresetName, t: number, out: MixedLight): MixedLight {
  const A = RESOLVED[a],
    B = RESOLVED[b];
  out.sky.copy(A.sky).lerp(B.sky, t);
  out.ground.copy(A.ground).lerp(B.ground, t);
  out.sun.copy(A.sun).lerp(B.sun, t);
  out.fog.copy(A.fog).lerp(B.fog, t);
  out.hemi = A.hemi + (B.hemi - A.hemi) * t;
  out.sunIntensity = A.sunIntensity + (B.sunIntensity - A.sunIntensity) * t;
  out.fogNear = A.fogNear + (B.fogNear - A.fogNear) * t;
  out.fogFar = A.fogFar + (B.fogFar - A.fogFar) * t;
  out.dir.copy(A.dir).lerp(B.dir, t).normalize();
  return out;
}

/**
 * Light through the day (B12): which preset holds at which clock hour. Between keys the presets
 * blend smoothly; mid-morning to late afternoon is plain daylight, golden hour sits either side.
 */
export const DAY_KEYS: readonly { hour: number; preset: LightPresetName }[] = [
  { hour: 0, preset: 'night' },
  { hour: 4.7, preset: 'night' },
  { hour: 5.6, preset: 'dusk' },
  { hour: 6.6, preset: 'golden' },
  { hour: 9, preset: 'day' },
  { hour: 15.5, preset: 'day' },
  { hour: 17.3, preset: 'golden' },
  { hour: 18.8, preset: 'dusk' },
  { hour: 20.2, preset: 'night' },
  { hour: 24, preset: 'night' },
];

/** The light at a clock hour (0 ≤ h < 24), written into `out`. */
export function lightAtHour(hour: number, out: MixedLight): MixedLight {
  const h = ((hour % 24) + 24) % 24;
  let a = DAY_KEYS[0],
    b = DAY_KEYS[1];
  for (let i = 1; i < DAY_KEYS.length - 1 && (DAY_KEYS[i]?.hour ?? 24) <= h; i++) {
    a = DAY_KEYS[i];
    b = DAY_KEYS[i + 1];
  }
  if (!a || !b) return blendLight('day', 'day', 0, out);
  const t = (h - a.hour) / (b.hour - a.hour);
  return blendLight(a.preset, b.preset, t * t * (3 - 2 * t), out); // smoothstep: no kinks at the keys
}

/** Snaps a value to the shadow-map texel grid so shadows don't shimmer as the camera moves. */
export const snapToTexel = (v: number, worldSize: number, mapSize: number): number => {
  const texel = worldSize / mapSize;
  return Math.round(v / texel) * texel;
};

const UP = new THREE.Vector3(0, 1, 0);
const AX = new THREE.Vector3(),
  AY = new THREE.Vector3(),
  AZ = new THREE.Vector3();

/**
 * The shadow frustum's centre for a focus on the ground, snapped to the shadow map's texel grid **in
 * the light's own axes** (audit fix). The sun's camera looks along its direction, so its texels run
 * along the light's right and up axes, not along world X and Z: snapping world X and Z (as before)
 * still moved the map by part of a texel whenever the camera moved, and shadow edges crawled and
 * shimmered as Rook walked. Snapped here, the map only ever moves by whole texels.
 * `dir` points toward the sun (normalised). Movement along it doesn't change the picture and is kept.
 */
export function snapShadowCenter(
  x: number,
  z: number,
  dir: THREE.Vector3,
  worldSize: number,
  mapSize: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  // The same axes THREE's lookAt gives the sun's shadow camera (eye on +dir looking at the target, up +Y).
  AZ.copy(dir);
  AX.crossVectors(UP, AZ);
  if (AX.lengthSq() < 1e-8) return out.set(snapToTexel(x, worldSize, mapSize), 0, snapToTexel(z, worldSize, mapSize)); // sun straight overhead
  AX.normalize();
  AY.crossVectors(AZ, AX);
  out.set(x, 0, z);
  const lx = snapToTexel(out.dot(AX), worldSize, mapSize),
    ly = snapToTexel(out.dot(AY), worldSize, mapSize),
    lz = out.dot(AZ);
  return out.set(0, 0, 0).addScaledVector(AX, lx).addScaledVector(AY, ly).addScaledVector(AZ, lz);
}

/**
 * Sun + hemisphere fill + fog (BUILD_PLAN.md §5.1). The sun's shadow frustum is refitted around the
 * camera focus every frame, so one shadow map covers exactly what is on screen.
 */
const HAZE_GREY = new THREE.Color('#9aa3a6');
/** Smoke's haze (B52): ash brown-grey. */
const HAZE_SMOKE = new THREE.Color('#7A6D60');
const HAZE_TMP = new THREE.Color();
/** Wind sway amplitude by weather (B66), metres per metre of height. */
const WIND: Readonly<Record<GradeWeather, number>> = { clear: 0.05, heat: 0.025, fog: 0.02, rain: 0.09, storm: 0.16 };
/** Road wetness by weather (B66, High). */
const WET: Readonly<Record<GradeWeather, number>> = { clear: 0, heat: 0, fog: 0.25, rain: 0.85, storm: 1 };

export class SceneLighting {
  private readonly hemi = new THREE.HemisphereLight();
  readonly sun = new THREE.DirectionalLight();
  private readonly light = newMixedLight();
  private readonly grade = newGrade();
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

  /** Direction toward the sun or moon (normalised; read-only). */
  get sunDir(): THREE.Vector3 {
    return this.light.dir;
  }

  /** The hour the picture shows: the held hour, else the clock's (B66). */
  get shownHour(): number {
    return this.hold ?? this.hour;
  }

  /** A fixed preset (look-dev, the sandbox): graded only for night (as at midnight), else neutral. */
  apply(name: LightPresetName): void {
    this.set(blendLight(name, name, 0, this.light), name === 'night' ? 0 : null);
  }

  /** Light for a clock hour (B12): blends between presets through the day, without allocating. */
  setHour(hour: number): void {
    this.hour = hour;
    const h = this.hold ?? hour;
    this.set(lightAtHour(h, this.light), h);
  }

  /** The clock hour last set (B54: photo mode starts its time of day here); noon without a clock. */
  hour = 12;
  /** An hour that wins over the clock's while set (B54: photo mode's time of day). */
  hold: number | null = null;
  /** Weather haze (B25), 0..1: fog closes in and greys the sky (fog days). */
  haze = 0;
  /** Smoke rather than fog (B52): the haze is browner. */
  smoke = false;
  /** Today's weather (B66): grades the light. Applied with the next light change. */
  weather: GradeWeather = 'clear';
  /** Exposure multiplier from the grade (B66); WorldView applies it to the renderer each frame. */
  exposure = 1;

  /** Sets the lights from `L`, graded for `gradeHour` (B66) unless null (neutral). */
  private set(L: MixedLight, gradeHour: number | null): void {
    const look = this.quality.look;
    const g = gradeHour !== null && look.grade ? gradeAt(gradeHour, this.weather, this.grade) : null;
    this.hemi.color.copy(L.sky);
    this.hemi.groundColor.copy(L.ground);
    this.hemi.intensity = L.hemi;
    this.sun.color.copy(L.sun);
    this.sun.intensity = L.sunIntensity;
    if (g) {
      this.sun.color.r *= g.key[0];
      this.sun.color.g *= g.key[1];
      this.sun.color.b *= g.key[2];
      this.hemi.color.r *= g.fill[0];
      this.hemi.color.g *= g.fill[1];
      this.hemi.color.b *= g.fill[2];
    }
    this.exposure = g ? g.exposure : 1;
    // The rim takes the moon's colour; its strength follows the night (gradeAt) even where grading is off.
    const rim = gradeHour === null ? 0 : (g ?? gradeAt(gradeHour, this.weather, this.grade)).rim;
    RIM.llRim.value = look.rim ? rim : 0;
    RIM.llRimColor.value.copy(this.sun.color);
    // Material looks (B66): lit windows and lamps glow up at night, wind by weather, wet roads in rain.
    const n = gradeHour === null ? 0 : nightness(gradeHour);
    LOOK.llGlow.value = look.windows ? 1 + 1.3 * n : 1;
    LOOK.llWind.value = look.sway && gradeHour !== null ? WIND[this.weather] : 0;
    LOOK.llWet.value = look.wetRoads && gradeHour !== null ? WET[this.weather] : 0;
    const h = this.haze;
    if (h > 0) HAZE_TMP.copy(L.fog).lerp(this.smoke ? HAZE_SMOKE : HAZE_GREY, (this.smoke ? 0.7 : 0.55) * h);
    const color = h > 0 ? HAZE_TMP : L.fog;
    const near = L.fogNear * (1 - 0.8 * h),
      far = L.fogFar * (1 - 0.62 * h);
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(color);
    else this.scene.background = color.clone();
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(color);
      this.scene.fog.near = near;
      this.scene.fog.far = far;
    } else this.scene.fog = new THREE.Fog(color.clone(), near, far);
  }

  /** Fits the shadow camera around `focus`; `viewRadius` should cover the visible ground. */
  update(focus: THREE.Vector3, viewRadius: number): void {
    // In 2 m steps: a zoom then resizes the texels a few times, not every frame (each resize shifts every shadow edge).
    this.radius = Math.max(8, Math.ceil(viewRadius / 2) * 2);
    const size = this.radius * 2;
    const d = this.light.dir;
    const c = snapShadowCenter(focus.x, focus.z, d, size, this.quality.shadowMapSize, this.sun.target.position);
    this.sun.position.set(c.x + d.x * 60, c.y + d.y * 60, c.z + d.z * 60);
    const cam = this.sun.shadow.camera;
    if (cam.right !== this.radius) {
      Object.assign(cam, { left: -this.radius, right: this.radius, top: this.radius, bottom: -this.radius, near: 1, far: 140 });
      cam.updateProjectionMatrix();
    }
  }
}
