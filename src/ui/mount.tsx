import { effect, type ReadonlySignal } from '@preact/signals';
import { render, type JSX } from 'preact';
import { Hud } from './hud/Hud';
import { lazyComponent } from './lazy';
import { RotateCard } from './menus/RotateCard';
import type { HudStore, SettingsStore } from './store';
import './theme.css';

export interface UiOptions {
  hud: HudStore;
  settings: SettingsStore;
  /** True while the game is paused behind the open menu. */
  paused: ReadonlySignal<boolean>;
  /** Motion reduced (B56): the setting or the system's preference. */
  reducedMotion?: ReadonlySignal<boolean>;
  /** The graphics tier in use now. */
  activeGraphics: string;
  closeMenu(): void;
  reload(): void;
}

// Menus load on demand (B16): they're a separate chunk, fetched once the game is running.
const Pause = lazyComponent(() => import('./menus/PauseMenu').then((m) => m.PauseMenu));
const Warning = lazyComponent(() => import('./menus/ContentWarning').then((m) => m.ContentWarning));
const Inventory = lazyComponent(() => import('./inventory/InventoryScreen').then((m) => m.InventoryScreen));
const Build = lazyComponent(() => import('./build/BuildMode').then((m) => m.BuildMode));
const Dawn = lazyComponent(() => import('./progress/DawnReport').then((m) => m.DawnReport));
const Ending = lazyComponent(() => import('./newgame/Ending').then((m) => m.Ending));
// Photo mode's panel (B54) loads with photo mode itself.
const Photo = lazyComponent(() => import('./photo/PhotoPanel').then((m) => m.PhotoPanel));
// The opening (B65): the title over the dusk scene, and the intro's captions; loaded only when they're shown.
const Title = lazyComponent(() => import('./opening/Title').then((m) => m.Title));
const Intro = lazyComponent(() => import('./opening/Intro').then((m) => m.Intro));
// The touch overlay (B36) loads the first time touch is the input in use (phones: at once).
const Touch = lazyComponent(() => import('./touch/TouchOverlay').then((m) => m.TouchOverlay));

/** Menus that take the whole screen: the HUD steps aside for them. */
const FULL = new Set(['warning', 'inventory', 'dawn', 'ending', 'photo', 'title', 'intro']);

function App(o: UiOptions): JSX.Element {
  const menu = o.hud.menu.value;
  const layout = o.hud.layout.value;
  const touch = o.hud.inputMode.value === 'touch' || layout.sizeClass !== 'desktop';
  const building = o.hud.build.value !== null;
  const homeTip = layout.canAddToHome && layout.sizeClass.startsWith('phone') && !o.settings.settings.value.homeScreenTipSeen;
  return (
    <>
      {!FULL.has(menu) && !building && <Hud hud={o.hud} />}
      {building && menu === 'none' && <Build.Lazy hud={o.hud} phone={layout.sizeClass.startsWith('phone')} />}
      {o.hud.inputMode.value === 'touch' && menu !== 'photo' && menu !== 'title' && menu !== 'intro' && (
        <Touch.Lazy hud={o.hud} settings={o.settings} />
      )}
      <RotateCard hud={o.hud} />
      {menu === 'settings' && (
        <Pause.Lazy
          store={o.settings}
          paused={o.paused.value}
          activeGraphics={o.activeGraphics}
          touch={touch}
          phone={layout.sizeClass.startsWith('phone')}
          homeTip={homeTip}
          onClose={o.closeMenu}
          onReload={o.reload}
          onPhoto={() => o.hud.actions.photo.open()}
          skills={o.hud.skills.value}
          fishLog={o.hud.fishLog.value}
          guide={o.hud.roster.value}
          saves={o.hud.saves.value ? { v: o.hud.saves.value, a: o.hud.actions.saves } : null}
          onTutorial={o.hud.tutorial.value ? () => o.hud.actions.tutorial.replay() : undefined}
        />
      )}
      {menu === 'warning' && <Warning.Lazy store={o.settings} onDone={o.closeMenu} />}
      {menu === 'inventory' && <Inventory.Lazy hud={o.hud} onClose={o.closeMenu} phone={layout.sizeClass.startsWith('phone')} />}
      {menu === 'dawn' && <Dawn.Lazy hud={o.hud} phone={layout.sizeClass.startsWith('phone')} />}
      {menu === 'title' && <Title.Lazy hud={o.hud} />}
      {menu === 'intro' && <Intro.Lazy hud={o.hud} />}
      {menu === 'ending' && <Ending.Lazy hud={o.hud} onClose={o.closeMenu} />}
      {menu === 'photo' && o.hud.photo.value && <Photo.Lazy v={o.hud.photo.value} a={o.hud.actions.photo} touch={touch} />}
    </>
  );
}

/**
 * Mounts the Preact UI over the game (B11). The theme follows the settings: Dark/Light, or Auto
 * (light by day, dark from dusk to dawn), with the HUD opacity as a CSS variable. Returns an unmount.
 */
export function mountUi(parent: HTMLElement, o: UiOptions): () => void {
  const root = document.createElement('div');
  root.id = 'ui';
  parent.appendChild(root);
  const stopTheme = effect(() => {
    const s = o.settings.settings.value;
    const clock = o.hud.clock.value;
    const dark = s.hudAuto ? clock !== null && clock.phase !== 'day' : s.hudTheme === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.setProperty('--ll-alpha', String(s.hudOpacity));
    // Accessibility (B56): the UI's size, reduced motion and flashing, and the colour-blind palette.
    root.style.setProperty('--ll-scale', String(s.textScale));
    root.dataset.motion = o.reducedMotion?.value ? 'reduced' : 'full';
    root.dataset.flashing = s.reduceFlashing ? 'reduced' : 'full';
    root.dataset.vision = s.colorVision;
  });
  // Layout (M1): size class, input mode and the open menu as attributes for the CSS; measured safe areas as variables.
  const stopLayout = effect(() => {
    const l = o.hud.layout.value;
    root.dataset.size = l.sizeClass;
    root.dataset.input = o.hud.inputMode.value;
    root.dataset.menu = o.hud.menu.value;
    for (const [k, v] of Object.entries({ t: l.safe.top, r: l.safe.right, b: l.safe.bottom, l: l.safe.left }))
      root.style.setProperty(`--safe-${k}`, `${v}px`);
  });
  render(<App {...o} />, root);
  // Fetch the menus in the background a moment after startup, so the first open is instant.
  const preload = setTimeout(
    () => void Promise.all([Pause.preload(), Inventory.preload(), Warning.preload(), Build.preload(), Dawn.preload()]),
    1500,
  );
  return () => {
    clearTimeout(preload);
    stopTheme();
    stopLayout();
    render(null, root);
    root.remove();
  };
}
