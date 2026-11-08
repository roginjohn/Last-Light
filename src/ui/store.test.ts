import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import { createHudStore, createSettingsStore } from './store';

describe('HUD store', () => {
  it('set() only notifies when a field changes', () => {
    const hud = createHudStore();
    let renders = 0;
    const stop = hud.vitals.subscribe(() => renders++);
    const v = { health: 50, healthMax: 100, stamina: 10, staminaMax: 100, down: false };
    hud.set(hud.vitals, v);
    hud.set(hud.vitals, { ...v });
    hud.set(hud.vitals, { ...v, health: 49 });
    stop();
    expect(renders).toBe(3); // initial subscribe + two real changes
  });

  it('keeps the newest feed entries and expires old ones', () => {
    const hud = createHudStore();
    for (let i = 0; i < 6; i++) hud.pushFeed(`Walker down ${i}`, '', i * 0.1);
    expect(hud.feed.value.map((f) => f.text)).toEqual(['Walker down 2', 'Walker down 3', 'Walker down 4', 'Walker down 5']);
    hud.expireFeed(4.35);
    expect(hud.feed.value.map((f) => f.text)).toEqual(['Walker down 4', 'Walker down 5']);
  });
});

describe('settings store', () => {
  const make = () => {
    const saved: Settings[] = [];
    return { store: createSettingsStore({ ...DEFAULT_SETTINGS }, (s) => saved.push(s)), saved };
  };

  it('applies and saves every change', () => {
    const { store, saved } = make();
    store.update({ hudTheme: 'light', fov: 30 });
    expect(store.settings.value).toMatchObject({ hudTheme: 'light', fov: 30 });
    expect(saved.at(-1)).toMatchObject({ hudTheme: 'light', fov: 30 });
  });

  it('parental lock: blood can’t change while locked; only the right PIN unlocks', () => {
    const { store } = make();
    store.update({ gore: 'off' });
    expect(store.lock('12')).toBe(false); // 4 digits
    expect(store.lock('2468')).toBe(true);
    expect(store.locked).toBe(true);
    store.update({ gore: 'full', parentalPin: '' }); // neither gets through
    expect(store.settings.value.gore).toBe('off');
    expect(store.locked).toBe(true);
    expect(store.unlock('1111')).toBe(false);
    expect(store.unlock('2468')).toBe(true);
    store.update({ gore: 'full' });
    expect(store.settings.value.gore).toBe('full');
  });
});
