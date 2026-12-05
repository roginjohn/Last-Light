import type { FieldGuideView } from '../roster/types';
import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { useFocusTrap } from '../controls';
import { EN_MENUS } from '../strings/enMenus';
import { EN_PHOTO } from '../strings/enPhoto';
import type { SettingsStore } from '../store';
import { Help, HomeScreenTip } from './Help';
import { QuickSettings } from './QuickSettings';
import { TouchSettings } from './TouchSettings';
import { AccessSettings } from './AccessSettings';
import { ControlsSettings } from './ControlsSettings';
import { Character } from './Character';
import { SavePage } from './SavePage';
import type { HudStore } from '../store';
import type { SkillsView } from '../progress/types';
import type { FishLogView } from '../fishing/types';
import './pause.css';

type Page = 'settings' | 'access' | 'controls' | 'touch' | 'help' | 'character' | 'save';

export interface PauseMenuProps {
  store: SettingsStore;
  /** Whether the game is paused behind the menu (night pause off keeps a night going). */
  paused: boolean;
  /** The graphics tier the game is running with now ("auto" resolved). */
  activeGraphics: string;
  /** A touch screen is in use (or the layout is a phone/tablet): shows the Touch controls page and touch help first. */
  touch: boolean;
  /** A phone layout: no keyboard or gamepad page (B56). */
  phone?: boolean;
  /** Show the one-time Add to Home Screen tip (iPhone Safari, not opened from the home screen). */
  homeTip: boolean;
  onClose(): void;
  /** Photo mode (B54): closes the menu and opens it. */
  onPhoto(): void;
  onReload(): void;
  /** Rook's level and skills (B20), for the Character page; null without progression. */
  skills?: SkillsView | null;
  /** The fish log (B27), shown on the Character page. */
  fishLog?: FishLogView | null;
  /** The field guide (B45), shown on the Character page. */
  guide?: FieldGuideView | null;
  /** Saves (B21), for the Save page; null on test pages (no saves). */
  saves?: { v: NonNullable<HudStore['saves']['value']>; a: HudStore['actions']['saves'] } | null;
  /** Starts the tutorial over (B59): only in a game with the tutorial. */
  onTutorial?: (() => void) | undefined;
}

const P = EN_MENUS.pause;
const TITLES: Record<Page, string> = {
  settings: EN_MENUS.settings.title,
  access: P.access,
  controls: P.controls,
  touch: P.touch,
  help: P.help,
  character: P.character,
  save: EN_MENUS.saves.title,
};

/**
 * The pause menu (M2, mockup 42), the same on desktop and phones: a rail (Resume, Settings, Touch
 * controls, Help) beside a sheet with the chosen page. Esc or the pause button opens it; Resume,
 * Close or Esc closes it. Focus starts on the sheet's first control and stays inside.
 */
export function PauseMenu(props: PauseMenuProps): JSX.Element {
  const [page, setPage] = useState<Page>('settings');
  const trap = useFocusTrap<HTMLDivElement>('.ll-sheet-body');
  const pages: Page[] = [
    ...(props.skills ? (['character'] as const) : []),
    'settings',
    'access',
    ...(props.phone ? [] : (['controls'] as const)),
    ...(props.touch ? (['touch'] as const) : []),
    'help',
    ...(props.saves ? (['save'] as const) : []),
  ];
  const shown = pages.includes(page) ? page : 'settings';
  const label: Record<Page, string> = {
    settings: P.settings,
    access: P.access,
    controls: P.controls,
    touch: P.touch,
    help: P.help,
    character: P.character,
    save: EN_MENUS.saves.title,
  };
  return (
    <div class="ll-pause-backdrop" data-ui-control>
      <div
        class="ll-pause"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ll-pm-title"
        data-ui-dialog
        ref={trap.ref}
        onKeyDown={trap.onKeyDown}
      >
        <nav class="ll-rail" aria-label={P.rail}>
          <button type="button" class="ll-rail-btn primary" onClick={props.onClose}>
            <span aria-hidden="true">▶</span> {P.resume}
          </button>
          <button type="button" class="ll-rail-btn" onClick={props.onPhoto}>
            {EN_PHOTO.pauseButton}
          </button>
          {pages.map((p) => (
            <button
              key={p}
              type="button"
              class="ll-rail-btn"
              data-page-tab
              aria-current={p === shown ? 'page' : undefined}
              onClick={() => setPage(p)}
            >
              {label[p]}
            </button>
          ))}
        </nav>
        <div class="ll-panel ll-sheet">
          <header>
            <h2 id="ll-pm-title">{TITLES[shown]}</h2>
            <span class="ll-sheet-status">
              {!props.touch && <kbd>Esc</kbd>}
              {props.paused ? EN_MENUS.settings.paused : EN_MENUS.settings.running}
            </span>
            <button type="button" class="ll-close" aria-label={P.close} onClick={props.onClose}>
              ×
            </button>
          </header>
          {props.homeTip && <HomeScreenTip onDismiss={() => props.store.update({ homeScreenTipSeen: true })} />}
          <div class="ll-sheet-body">
            {shown === 'settings' && <QuickSettings store={props.store} activeGraphics={props.activeGraphics} onReload={props.onReload} />}
            {shown === 'access' && <AccessSettings store={props.store} />}
            {shown === 'controls' && <ControlsSettings store={props.store} />}
            {shown === 'touch' && <TouchSettings store={props.store} />}
            {shown === 'help' && <Help touch={props.touch} onReplay={props.onTutorial} />}
            {shown === 'character' && props.skills && <Character v={props.skills} fish={props.fishLog} guide={props.guide} />}
            {shown === 'save' && props.saves && <SavePage v={props.saves.v} a={props.saves.a} />}
          </div>
        </div>
      </div>
    </div>
  );
}
