import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './settings';

const store = (init: Record<string, string> = {}) => {
  const data = { ...init };
  return { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), data };
};

describe('settings', () => {
  it('defaults to Full gore with damage numbers and full shake (GAME_PLAN D3)', () => {
    expect(loadSettings(null, new URLSearchParams())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.gore).toBe('full');
  });
  it('round-trips through storage and ignores malformed values', () => {
    const s = store();
    saveSettings(s, { gore: 'low', damageNumbers: false, screenShake: 0.4 });
    expect(loadSettings(s, new URLSearchParams())).toEqual({ gore: 'low', damageNumbers: false, screenShake: 0.4 });
    const bad = store({ 'last-light.settings': '{"gore":"extreme","screenShake":7}' });
    expect(loadSettings(bad, new URLSearchParams())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(store({ 'last-light.settings': 'not json' }), new URLSearchParams())).toEqual(DEFAULT_SETTINGS);
  });
  it('URL options override saved settings', () => {
    const s = store();
    saveSettings(s, { gore: 'full', damageNumbers: true, screenShake: 1 });
    expect(loadSettings(s, new URLSearchParams('gore=off&damagenumbers=0&shake=0.25'))).toEqual({
      gore: 'off',
      damageNumbers: false,
      screenShake: 0.25,
    });
  });
});
