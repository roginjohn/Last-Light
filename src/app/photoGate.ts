import type { InputState } from '../platform/input';
import type { PhotoHost, PhotoMode } from './photo/photoMode';
import type { GameUi } from './gameUi';
import type { Screen, ScreenStack } from './screens';

/**
 * Opens and closes photo mode (B54) for the game: its screen on the stack (paused as the pause menu
 * is), its code loaded the first time, and closing it when another screen (the dawn report, the
 * run's end) comes up over it. While it's open it owns the camera and the frame's drawing.
 */
export class PhotoGate {
  private mode: PhotoMode | null = null;
  private loading = false;
  /** Bumped to cancel an open still loading (a menu came up, P again, or close()). */
  private ticket = 0;
  private readonly screen: Screen;

  constructor(
    private readonly screens: ScreenStack,
    private readonly ui: GameUi,
    private readonly host: () => Omit<PhotoHost, 'close' | 'hud'>,
    private readonly resized: () => void,
  ) {
    const hud = ui.hud,
      paused = ui.paused;
    this.screen = {
      id: 'photo',
      get pausesSim() {
        return paused.value; // as the pause menu: not at night with Night pause off
      },
      onEnter: () => (hud.menu.value = 'photo'),
      onExit: () => {
        if (hud.menu.peek() === 'photo') hud.menu.value = 'none';
      },
    };
    hud.actions.photo = { ...hud.actions.photo, open: () => this.open(), close: () => this.close() };
  }

  get active(): boolean {
    return this.mode !== null;
  }

  /** Where the photo camera looks (the world streams around it), or null while closed. */
  get focus(): { x: number; z: number } | null {
    return this.mode?.focus ?? null;
  }

  /**
   * Call first in the frame's menu input: P opens photo mode; true while it has the input (and the
   * camera), with the touch controls let go (it reads its own keys and drags).
   */
  input(input: InputState, touch: { reset(): void } | null): boolean {
    if (this.mode && this.ui.hud.menu.peek() !== 'photo') this.close(); // another screen came up over it
    if (this.loading && (this.ui.menuOpen || input.wasPressed('photo')))
      this.cancel(); // changed their mind
    else if (!this.mode && input.wasPressed('photo')) this.open();
    if (this.mode) touch?.reset();
    return this.mode !== null;
  }

  frame(dt: number): void {
    this.mode?.frame(dt);
  }

  debug(): string {
    return this.mode?.debug() ?? 'off';
  }

  open(): void {
    if (this.mode || this.loading) return;
    if (this.screens.top?.id === 'settings') this.ui.toggleSettings();
    if (this.ui.menuOpen || this.ui.hud.build.peek() !== null) return;
    this.loading = true;
    const ticket = ++this.ticket;
    void import('./photo/photoMode').then(({ createPhotoMode }) => {
      if (ticket !== this.ticket) return; // cancelled while it loaded
      this.loading = false;
      if (this.ui.menuOpen) return; // something else opened while it loaded
      this.mode = createPhotoMode({ ...this.host(), hud: this.ui.hud, close: () => this.close() });
      this.screens.push(this.screen);
      this.resized();
    });
  }

  close(): void {
    this.cancel();
    if (!this.mode) return;
    this.mode.dispose();
    this.mode = null;
    this.screens.remove('photo');
    this.resized();
  }

  /** Drops an open that is still loading: the player's last word wins over a slow first load. */
  private cancel(): void {
    this.ticket++;
    this.loading = false;
  }
}
