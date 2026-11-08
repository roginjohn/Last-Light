import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, hashPin, loadSettings, saveSettings } from './settings';

const store = (init: Record<string, string> = {}) => {
  const data = { ...init };
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), data };
};
const none = new URLSearchParams();

describe('settings', () => {
  it('defaults: Full gore, dark HUD, perspective camera, auto graphics, night pause on (GAME_PLAN D3–D5)', () => {
    expect(loadSettings(null, none)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({
      gore: 'full',
      hudTheme: 'dark',
      cameraMode: 'perspective',
      graphics: 'auto',
      nightPause: true,
    });
  });

  it('round-trips through storage and ignores malformed values field by field', () => {
    const s = store();
    const mine = { ...DEFAULT_SETTINGS, gore: 'low' as const, hudTheme: 'light' as const, fov: 30, zoom: 12, contentWarningSeen: true };
    saveSettings(s, mine);
    expect(loadSettings(s, none)).toEqual(mine);
    const bad = store({
      'last-light.settings': '{"gore":"extreme","screenShake":7,"fov":90,"hudTheme":"neon","nightPause":"yes","zoom":10}',
    });
    expect(loadSettings(bad, none)).toEqual({ ...DEFAULT_SETTINGS, zoom: 10 });
    expect(loadSettings(store({ 'last-light.settings': 'not json' }), none)).toEqual(DEFAULT_SETTINGS);
  });

  it('URL options override saved settings, except gore under the parental lock', () => {
    const s = store();
    saveSettings(s, { ...DEFAULT_SETTINGS });
    expect(loadSettings(s, new URLSearchParams('gore=off&damagenumbers=0&shake=0.25'))).toMatchObject({
      gore: 'off',
      damageNumbers: false,
      screenShake: 0.25,
    });
    saveSettings(s, { ...DEFAULT_SETTINGS, gore: 'off', parentalPin: hashPin('1234') });
    expect(loadSettings(s, new URLSearchParams('gore=full')).gore).toBe('off');
  });

  it('hashes PINs stably and differently', () => {
    expect(hashPin('1234')).toBe(hashPin('1234'));
    expect(hashPin('1234')).not.toBe(hashPin('4321'));
    expect(hashPin('1234')).toMatch(/^[0-9a-f]{8}$/);
  });
});
