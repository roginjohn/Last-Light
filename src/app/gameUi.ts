import { computed, effect, signal } from '@preact/signals';
import { motionReduced, type Settings } from '../core/settings';
import type { WorldView } from '../render/worldView';
import { mountUi } from '../ui/mount';
import { setComfort } from '../render/comfort';
import { createHudStore, createSettingsStore, type HudStore, type SettingsStore } from '../ui/store';
import type { Screen, ScreenStack } from './screens';
import type { Layout } from '../platform/device';

/**
 * The game's side of the UI (B11): the HUD and settings stores, the menus as screens on the stack
 * (quick settings, the first-launch content warning), and settings applied live: the camera here,
 * gore/shake/damage numbers through the shared `live` settings object features read at use time.
 */
export class GameUi {
  readonly hud: HudStore = createHudStore();
  readonly settings: SettingsStore;
  /** One mutable settings object shared with features, kept in step with the store. */
  readonly live: Settings;
  private readonly settingsScreen: Screen;
  private readonly warningScreen: Screen;
  /** The inventory (B13): the game keeps running behind it (mockup 08). */
  private readonly inventoryScreen: Screen;
  /** The dawn report (B20): the game waits until the day is started. */
  private readonly dawnScreen: Screen;
  private readonly stop: (() => void)[] = [];
  /** The system's "reduce motion" preference (B56), followed live. */
  private readonly systemMotion = signal(false);
  /** Motion reduced (B56): the setting, or the system's preference on auto. */
  readonly reducedMotion = computed(() => motionReduced(this.settings.settings.value, this.systemMotion.value));
  /** True while the game is paused behind the open menu. */
  readonly paused = computed(() => {
    const menu = this.hud.menu.value;
    if (menu === 'none' || menu === 'inventory') return false;
    if (menu === 'warning' || menu === 'dawn' || menu === 'ending' || menu === 'title' || menu === 'intro') return true;
    // Night pause off: a menu doesn't stop the night (nightfall to dawn), so the horde keeps coming.
    return this.settings.settings.value.nightPause || this.hud.clock.value?.phase !== 'night';
  });

  constructor(
    initial: Settings,
    save: (s: Settings) => void,
    private readonly screens: ScreenStack,
    private readonly view: WorldView,
    private readonly activeGraphics: string,
  ) {
    this.live = { ...initial };
    this.settings = createSettingsStore(initial, save);
    const paused = this.paused;
    this.settingsScreen = {
      id: 'settings',
      get pausesSim() {
        return paused.value;
      },
      onEnter: () => (this.hud.menu.value = 'settings'),
      onExit: () => this.back(),
    };
    this.warningScreen = {
      id: 'warning',
      pausesSim: true,
      onEnter: () => (this.hud.menu.value = 'warning'),
      onExit: () => this.back(),
    };
    this.inventoryScreen = {
      id: 'inventory',
      pausesSim: false,
      onEnter: () => (this.hud.menu.value = 'inventory'),
      onExit: () => (this.hud.menu.value = 'none'),
    };
    this.dawnScreen = {
      id: 'dawn',
      pausesSim: true,
      onEnter: () => (this.hud.menu.value = 'dawn'),
      onExit: () => (this.hud.menu.value = 'none'),
    };
    const ending: Screen = {
      id: 'ending',
      pausesSim: true,
      onEnter: () => (this.hud.menu.value = 'ending'),
      onExit: () => (this.hud.menu.value = 'none'),
    };
    // Portrait on a phone pauses play behind the "turn sideways" card (M1). A base screen whose
    // pause follows the layout, so it never sits on top of a menu (menus work in portrait).
    const layout = this.hud.layout;
    this.screens.push({
      id: 'orientation',
      get pausesSim() {
        return layout.value.sizeClass === 'phone-portrait';
      },
    });
    this.hud.actions.open = (m) => (m === 'settings' ? this.toggleSettings() : m === 'map' ? this.toggleMap() : this.toggleInventory());
    // The dawn report comes up over anything but the content warning; Start day (or Esc) closes it.
    this.stop.push(
      effect(() => {
        const d = this.hud.dawn.value;
        if (d && !this.screens.has('dawn') && !this.screens.has('warning')) {
          for (const s of [this.inventoryScreen, this.settingsScreen]) if (this.screens.has(s.id)) this.screens.toggle(s);
          this.screens.push(this.dawnScreen);
        } else if (!d && this.screens.has('dawn')) this.screens.toggle(this.dawnScreen);
      }),
      // The run's end (B39) comes up over everything but the content warning, until it's closed.
      effect(() => {
        const on = !!this.hud.ending.value;
        if (on !== this.screens.has('ending') && !this.screens.has('warning')) this.screens.toggle(ending);
      }),
    );
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (mq) {
      const follow = (): void => void (this.systemMotion.value = mq.matches);
      follow();
      mq.addEventListener?.('change', follow);
      this.stop.push(() => mq.removeEventListener?.('change', follow));
    }
    this.stop.push(
      effect(() => {
        const s = this.settings.settings.value;
        Object.assign(this.live, s);
        if (this.reducedMotion.value) this.live.screenShake = 0; // features read the live object
        setComfort(s.reduceFlashing, s.colorVision);
        this.view.setCamera({ mode: s.cameraMode, fov: s.fov, distance: s.zoom });
      }),
    );
  }

  /** Mounts the UI and, on first launch, shows the content warning before play. */
  start(parent: HTMLElement): void {
    this.stop.push(
      mountUi(parent, {
        hud: this.hud,
        settings: this.settings,
        paused: this.paused,
        reducedMotion: this.reducedMotion,
        activeGraphics: this.activeGraphics,
        closeMenu: () => this.closeMenu(),
        reload: () => location.reload(),
      }),
    );
    if (!this.settings.settings.peek().contentWarningSeen) this.screens.push(this.warningScreen);
  }

  /**
   * The opening (B65): the title or the intro as a screen that pauses the world; the warning and the
   * settings come up over it and give it back. Returns what takes it away.
   */
  cover(id: 'title' | 'intro'): () => void {
    this.screens.push({ id, pausesSim: true, onEnter: () => (this.hud.menu.value = id), onExit: () => this.back() });
    return () => this.screens.remove(id);
  }

  /** A menu closed: the one under it is on screen again (the title under the settings), or none. */
  private back(): void {
    const id = this.screens.top?.id;
    this.hud.menu.value = id === 'title' || id === 'intro' ? id : 'none';
  }

  /** Esc: closes the inventory if it's open, otherwise opens or closes quick settings (the content warning can't be skipped). */
  toggleSettings(): void {
    if (this.screens.has('warning')) return;
    if (this.screens.top?.id === 'intro') return this.hud.actions.opening.skip(); // Esc skips the intro (B65)
    if (this.screens.top?.id === 'title') return this.screens.push(this.settingsScreen); // over the title, which stays
    if (this.screens.has('dawn')) return this.hud.actions.progress.startDay();
    if (this.screens.has('inventory')) return this.screens.toggle(this.inventoryScreen);
    this.screens.toggle(this.settingsScreen);
  }

  openSettings(): void {
    if (['warning', 'settings', 'dawn', 'photo'].some((id) => this.screens.has(id))) return; // the dawn report already pauses; photo mode keeps its own
    if (this.screens.has('inventory')) this.screens.toggle(this.inventoryScreen);
    this.screens.push(this.settingsScreen);
  }

  /** Tab / I: opens or closes the inventory (not over another menu, and only with an inventory). */
  toggleInventory(tab?: string): void {
    if (['warning', 'settings', 'dawn', 'title', 'intro'].some((id) => this.screens.has(id)) || !this.hud.inventory.peek()) return;
    const open = this.screens.has('inventory');
    // M with the menu open on another tab switches to the map rather than closing (B32).
    if (open && tab && this.hud.menuTab.peek() !== tab) {
      this.hud.menuTab.value = tab;
      return;
    }
    if (!open) this.hud.menuTab.value = tab ?? 'backpack';
    this.screens.toggle(this.inventoryScreen);
  }

  /** M (B32): the menu on its Map tab. */
  toggleMap(): void {
    if (this.hud.hasMap.peek()) this.toggleInventory('map');
  }

  private closeMenu(): void {
    const top = this.screens.top;
    if (top === this.dawnScreen) return this.hud.actions.progress.startDay();
    if (top?.id === 'ending') return void (this.hud.ending.value = null);
    if (top === this.settingsScreen || top === this.warningScreen || top === this.inventoryScreen) this.screens.pop();
  }

  /** A menu is open: game input is held back. */
  get menuOpen(): boolean {
    return this.hud.menu.peek() !== 'none';
  }

  setLayout(l: Layout): void {
    this.hud.layout.value = l;
  }

  toggleCamera(): void {
    const s = this.settings.settings.peek();
    this.settings.update({ cameraMode: s.cameraMode === 'perspective' ? 'orthographic' : 'perspective' });
  }

  /** Mouse-wheel zoom: the camera moves and the new distance is remembered. */
  zoom(steps: number): void {
    this.view.rig.zoom(steps);
    this.settings.update({ zoom: Math.round(this.view.rig.zoomTarget * 10) / 10 });
  }

  frame(now: number): void {
    this.hud.expireFeed(now);
  }

  dispose(): void {
    for (const s of this.stop.splice(0)) s();
  }
}
