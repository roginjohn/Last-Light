import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { InputState } from '../platform/input';
import type { WorldView } from '../render/worldView';
import { GameUi } from './gameUi';
import type { PhotoHost } from './photo/photoMode';
import { PhotoGate } from './photoGate';
import { ScreenStack } from './screens';

// Photo mode's code loads the first time it opens; hold that load until the test lets it finish.
let release!: () => void;
const loaded = new Promise<void>((r) => (release = r));
vi.mock('./photo/photoMode', async () => {
  await loaded;
  return { createPhotoMode: () => ({ focus: { x: 0, z: 0 }, frame() {}, debug: () => 'on', dispose() {} }) };
});

const keys = (...pressed: string[]) => ({ wasPressed: (a: string) => pressed.includes(a) }) as unknown as InputState;
const settle = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const view = { setCamera() {}, rig: { zoom() {}, zoomTarget: 20 } } as unknown as WorldView;
  const screens = new ScreenStack();
  screens.push({ id: 'game', pausesSim: false });
  const ui = new GameUi({ ...DEFAULT_SETTINGS, contentWarningSeen: true }, () => {}, screens, view, 'medium');
  const gate = new PhotoGate(
    screens,
    ui,
    () => ({}) as Omit<PhotoHost, 'close' | 'hud'>,
    () => {},
  );
  return { ui, screens, gate, base: screens.top?.id };
}

describe('PhotoGate', () => {
  it('a menu, P again or close() while the first load runs cancels the open (the player’s last word wins)', async () => {
    const menu = setup();
    menu.gate.input(keys('photo'), null); // P: starts loading
    menu.ui.toggleSettings(); // then a menu comes up
    menu.gate.input(keys(), null);
    menu.ui.toggleSettings(); // and goes away again before the load ends

    const again = setup();
    again.gate.input(keys('photo'), null);
    again.gate.input(keys('photo'), null); // P twice: changed their mind

    const closed = setup();
    closed.ui.hud.actions.photo.open();
    closed.ui.hud.actions.photo.close();

    release();
    await settle();
    for (const s of [menu, again, closed]) {
      expect(s.gate.active).toBe(false);
      expect(s.screens.top?.id).toBe(s.base);
    }
  });

  it('opens once loaded, and P opens it again after a cancel', async () => {
    const s = setup();
    s.gate.input(keys('photo'), null);
    await settle();
    expect(s.gate.active).toBe(true);
    expect(s.screens.top?.id).toBe('photo');
    s.gate.close();
    expect(s.screens.top?.id).toBe(s.base);
  });
});
