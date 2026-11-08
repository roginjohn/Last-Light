import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { WorldView } from '../render/worldView';
import { GameUi } from './gameUi';
import { ScreenStack } from './screens';

const night = {
  wave: 0,
  waves: 2,
  timeLeft: 60,
  alive: 5,
  wallsStanding: 18,
  wallsTotal: 18,
  canRepair: false,
  repairing: false,
  backpack: false,
};

function setup(nightPause: boolean) {
  const cameras: unknown[] = [];
  const view = { setCamera: (o: unknown) => cameras.push(o), rig: { zoom() {}, zoomTarget: 20 } } as unknown as WorldView;
  const screens = new ScreenStack();
  screens.push({ id: 'game', pausesSim: false });
  const ui = new GameUi({ ...DEFAULT_SETTINGS, nightPause, contentWarningSeen: true }, () => {}, screens, view, 'medium');
  return { ui, screens, cameras };
}

describe('GameUi', () => {
  it('quick settings pause the game, except during a night when night pause is off', () => {
    const on = setup(true);
    on.ui.hud.night.value = { ...night, phase: 'wave' };
    on.ui.toggleSettings();
    expect(on.ui.menuOpen).toBe(true);
    expect(on.screens.simPaused).toBe(true);

    const off = setup(false);
    off.ui.toggleSettings();
    expect(off.screens.simPaused).toBe(true); // no night: menus always pause
    off.ui.hud.night.value = { ...night, phase: 'wave' };
    expect(off.screens.simPaused).toBe(false); // the night goes on behind the menu
    off.ui.hud.night.value = { ...night, phase: 'dawn' };
    expect(off.screens.simPaused).toBe(true);
    off.ui.toggleSettings();
    expect(off.ui.menuOpen).toBe(false);
    expect(off.screens.simPaused).toBe(false);
  });

  it('applies camera settings live; V and the wheel update (and save) them', () => {
    const { ui, cameras } = setup(true);
    expect(cameras.at(-1)).toEqual({ mode: 'perspective', fov: 38, distance: 16.5 });
    ui.toggleCamera();
    expect(cameras.at(-1)).toMatchObject({ mode: 'orthographic' });
    ui.zoom(2);
    expect(ui.settings.settings.value.zoom).toBe(20);
    expect(ui.live.cameraMode).toBe('orthographic'); // features read the live object
  });
});
