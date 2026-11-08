/**
 * Player settings (B08; the settings screen arrives with the HUD in B11). Saved in localStorage;
 * URL options override them for testing (`?gore=off|low|full`, `?damagenumbers=0`, `?shake=0.5`).
 */
export type GoreLevel = 'off' | 'low' | 'full';

export interface Settings {
  /** Blood on hits and kills (GAME_PLAN D3): Off = dust puffs, Low = small splats, Full = sprays and pools. */
  gore: GoreLevel;
  damageNumbers: boolean;
  /** Screen shake scale 0..1 (accessibility: reduce screen shake). */
  screenShake: number;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = { gore: 'full', damageNumbers: true, screenShake: 1 };
const KEY = 'last-light.settings';
const GORE: readonly GoreLevel[] = ['off', 'low', 'full'];

interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Saved settings (ignoring anything malformed), then URL overrides. */
export function loadSettings(storage: KeyValueStore | null, params: URLSearchParams): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS };
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<Record<keyof Settings, unknown>>;
    if (GORE.includes(saved.gore as GoreLevel)) s.gore = saved.gore as GoreLevel;
    if (typeof saved.damageNumbers === 'boolean') s.damageNumbers = saved.damageNumbers;
    if (typeof saved.screenShake === 'number' && saved.screenShake >= 0 && saved.screenShake <= 1) s.screenShake = saved.screenShake;
  } catch {
    // Corrupt saved settings: keep the defaults.
  }
  const gore = params.get('gore');
  if (GORE.includes(gore as GoreLevel)) s.gore = gore as GoreLevel;
  if (params.has('damagenumbers')) s.damageNumbers = params.get('damagenumbers') !== '0';
  const shake = Number(params.get('shake'));
  if (params.has('shake') && shake >= 0 && shake <= 1) s.screenShake = shake;
  return s;
}

export function saveSettings(storage: KeyValueStore | null, s: Settings): void {
  storage?.setItem(KEY, JSON.stringify(s));
}
