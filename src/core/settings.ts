/**
 * Player settings (B08, the quick-settings screen in B11). Saved in localStorage; URL options
 * override them for testing (`?gore=off|low|full`, `?damagenumbers=0`, `?shake=0.5`).
 * Anything malformed in storage falls back to its default, field by field.
 */
export type GoreLevel = 'off' | 'low' | 'full';
type HudTheme = 'dark' | 'light';
type CameraModeSetting = 'perspective' | 'orthographic';
type GraphicsSetting = 'auto' | 'low' | 'medium' | 'high';
type CameraTurn = 'snap' | 'free';
type TouchSize = 'small' | 'medium' | 'large';
type Motion = 'auto' | 'on' | 'off';
export type ColorVision = 'off' | 'redgreen' | 'blueyellow';

export interface Settings {
  /** Blood on hits and kills (GAME_PLAN D3): Off = dust puffs, Low = small splats, Full = sprays and pools. */
  gore: GoreLevel;
  damageNumbers: boolean;
  /** Screen shake scale 0..1 (accessibility: reduce screen shake). */
  screenShake: number;
  /** HUD theme (GAME_PLAN D4): dark by default. */
  hudTheme: HudTheme;
  /** Auto: light by day, dark at night (follows the night once the day/night cycle exists, B12). */
  hudAuto: boolean;
  /** HUD panel opacity 0.4..1. */
  hudOpacity: number;
  cameraMode: CameraModeSetting;
  /** Vertical field of view, degrees (perspective). */
  fov: number;
  /** Camera distance, metres. */
  zoom: number;
  /** Applies on the next load. */
  graphics: GraphicsSetting;
  /** Menus pause the game during a night too. Off: the night keeps going behind them. */
  nightPause: boolean;
  /** Hard mode (B16): zombie hits can infect; antibiotics cure. Off by default. */
  infection: boolean;
  /** Volumes 0..1 (B29): master and each group. */
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  uiVolume: number;
  /** Sound pauses while the game is in the background (another tab or app). */
  muteInBackground: boolean;
  /** Quick fishing (B27): hold to reel with no tension bar, for 75% of the catch and no rare fish. Off by default. */
  quickFish: boolean;
  /** The first-launch content warning was answered. */
  contentWarningSeen: boolean;
  /** Parental lock (GAME_PLAN D3): a PIN hash that locks the blood setting, or "" when unlocked. */
  parentalPin: string;
  /** Camera turning (M1, D5 amended): snap to 45° steps when a turn ends, or stay where it was left. */
  cameraTurn: CameraTurn;
  /** Touch: tapping Attack swings at the nearest zombie in front (MOBILE_PLAN Q3: on by default). */
  aimAssist: boolean;
  /** Touch control size: small ×0.85, medium ×1, large ×1.2. */
  touchSize: TouchSize;
  /** Touch: mirror the controls (stick on the right). */
  leftHanded: boolean;
  /** Touch control opacity 0.3..1. */
  touchOpacity: number;
  /** Touch: holding the stick at the rim for 0.6 s locks sprint until it's released. */
  sprintLock: boolean;
  /** Battery saver: caps the frame rate at 30 fps. */
  batterySaver: boolean;
  /** The one-time "Add to Home Screen" tip was shown (iPhone). */
  homeScreenTipSeen: boolean;
  /** Accessibility (B56): the size of all UI text and panels, 1..1.5. */
  textScale: number;
  /** Reduce motion (B56): auto follows the system setting; on stops shake, sways and UI animation. */
  reduceMotion: Motion;
  /** Reduce flashing (B56): lightning, muzzle flashes and blasts are dimmed and softened. */
  reduceFlashing: boolean;
  /** Colour-blind cues (B56): a palette for red-green or blue-yellow colour blindness (shapes and icons always). */
  colorVision: ColorVision;
  /** Subtitles for sound cues (B56): what was heard and from which side. */
  subtitles: boolean;
  /** Field notes (B65): a hint at the moment it matters, at most one every 90 s. */
  hints: boolean;
  /** Rebinding (B56): actions whose keys or buttons the player changed, action → codes. The rest keep their defaults. */
  keyBindings: Readonly<Record<string, readonly string[]>>;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = {
  gore: 'full',
  damageNumbers: true,
  screenShake: 1,
  hudTheme: 'dark',
  hudAuto: false,
  hudOpacity: 0.85,
  cameraMode: 'perspective',
  fov: 38,
  zoom: 16.5,
  graphics: 'auto',
  nightPause: true,
  infection: false,
  quickFish: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.9,
  ambienceVolume: 0.7,
  uiVolume: 0.6,
  muteInBackground: true,
  contentWarningSeen: false,
  parentalPin: '',
  cameraTurn: 'snap',
  aimAssist: true,
  touchSize: 'medium',
  leftHanded: false,
  touchOpacity: 0.85,
  sprintLock: true,
  batterySaver: false,
  homeScreenTipSeen: false,
  textScale: 1,
  reduceMotion: 'auto',
  reduceFlashing: false,
  colorVision: 'off',
  subtitles: false,
  hints: true,
  keyBindings: {},
};

/** Slider ranges, shared by validation and the settings screen. */
export const SETTING_RANGES = {
  screenShake: [0, 1],
  hudOpacity: [0.4, 1],
  fov: [26, 50],
  zoom: [10, 34],
  touchOpacity: [0.3, 1],
  masterVolume: [0, 1],
  musicVolume: [0, 1],
  sfxVolume: [0, 1],
  ambienceVolume: [0, 1],
  uiVolume: [0, 1],
  textScale: [1, 1.5],
} as const satisfies Partial<Record<keyof Settings, readonly [number, number]>>;

const KEY = 'last-light.settings';
const CHOICES = {
  gore: ['off', 'low', 'full'],
  hudTheme: ['dark', 'light'],
  cameraMode: ['perspective', 'orthographic'],
  graphics: ['auto', 'low', 'medium', 'high'],
  cameraTurn: ['snap', 'free'],
  touchSize: ['small', 'medium', 'large'],
  reduceMotion: ['auto', 'on', 'off'],
  colorVision: ['off', 'redgreen', 'blueyellow'],
} as const satisfies Partial<Record<keyof Settings, readonly string[]>>;

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** True if `value` is a valid value for setting `key`. */
function valid<K extends keyof Settings>(key: K, value: unknown): value is Settings[K] {
  const def = DEFAULT_SETTINGS[key];
  if (key === 'keyBindings')
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      Object.values(value).every(
        (codes) => Array.isArray(codes) && codes.length <= 8 && codes.every((c) => typeof c === 'string' && c.length < 32),
      )
    );
  if (key in CHOICES) return (CHOICES[key as keyof typeof CHOICES] as readonly unknown[]).includes(value);
  if (key in SETTING_RANGES) {
    const [lo, hi] = SETTING_RANGES[key as keyof typeof SETTING_RANGES];
    return typeof value === 'number' && value >= lo && value <= hi;
  }
  return typeof value === typeof def;
}

/** Saved settings (ignoring anything malformed), then URL overrides. */
export function loadSettings(storage: KeyValueStore | null, params: URLSearchParams): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const key of Object.keys(s) as (keyof Settings)[]) if (valid(key, saved[key])) Object.assign(s, { [key]: saved[key] });
  } catch {
    // Corrupt saved settings: keep the defaults.
  }
  const gore = params.get('gore');
  if (valid('gore', gore) && !s.parentalPin) s.gore = gore;
  if (params.has('damagenumbers')) s.damageNumbers = params.get('damagenumbers') !== '0';
  const shake = Number(params.get('shake'));
  if (params.has('shake') && valid('screenShake', shake)) s.screenShake = shake;
  return s;
}

/** Whether motion is reduced: the setting, or the system's "reduce motion" when it's on auto. */
export function motionReduced(s: Pick<Settings, 'reduceMotion'>, systemPrefers: boolean): boolean {
  return s.reduceMotion === 'on' || (s.reduceMotion === 'auto' && systemPrefers);
}

export function saveSettings(storage: KeyValueStore | null, s: Settings): void {
  try {
    storage?.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked (private mode): settings last for this session only.
  }
}

/**
 * Hash for the parental-lock PIN (FNV-1a, salted). It keeps the PIN out of plain sight; it is a
 * deterrent for younger players, not security: clearing site data removes the lock.
 */
export function hashPin(pin: string): string {
  let h = 0x811c9dc5;
  for (const ch of `last-light:${pin}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
