import type { JSX } from 'preact';
import { SETTING_RANGES, type GoreLevel } from '../../core/settings';
import { Choice, Slider, Switch, useFocusTrap } from '../controls';
import { EN } from '../strings/en';
import type { SettingsStore } from '../store';
import { ParentalLock } from './ParentalLock';

const S = EN.settings;

export const GORE_OPTIONS = [
  { value: 'off', label: S.goreOff, note: S.goreOffNote },
  { value: 'low', label: S.goreLow, note: S.goreLowNote },
  { value: 'full', label: S.goreFull, note: S.goreFullNote },
] as const satisfies readonly { value: GoreLevel; label: string; note: string }[];

export interface QuickSettingsProps {
  store: SettingsStore;
  /** Whether the game is paused behind the menu (night pause off keeps a night going). */
  paused: boolean;
  /** The graphics tier the game is running with now ("auto" resolved). */
  activeGraphics: string;
  onClose(): void;
  onReload(): void;
}

/**
 * Quick settings (mockup 16, GAME_PLAN "Quick settings"): HUD theme and opacity, blood, camera,
 * graphics tier, night pause. Every change applies and saves at once (graphics after a reload).
 * Fully keyboard-navigable: focus is trapped inside, radio groups use arrow keys, Esc closes.
 */
export function QuickSettings(props: QuickSettingsProps): JSX.Element {
  const { store } = props;
  const s = store.settings.value;
  const set = store.update;
  const trap = useFocusTrap<HTMLDivElement>();
  const [fovLo, fovHi] = SETTING_RANGES.fov;
  const [zoomLo, zoomHi] = SETTING_RANGES.zoom;
  const [opLo, opHi] = SETTING_RANGES.hudOpacity;
  const gfxChanged = s.graphics !== 'auto' && s.graphics !== props.activeGraphics;
  return (
    <div
      class="ll-panel ll-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ll-qs-title"
      data-ui-dialog
      ref={trap.ref}
      onKeyDown={trap.onKeyDown}
    >
      <header>
        <h2 id="ll-qs-title">{S.title}</h2>
        <span>
          <kbd>Esc</kbd>
          {`${S.close} · ${props.paused ? S.paused : S.running}`}
        </span>
      </header>

      <section class="ll-section">
        <h3>{S.hudTheme}</h3>
        <Choice
          label={S.hudTheme}
          value={s.hudTheme}
          onChange={(hudTheme) => set({ hudTheme })}
          options={[
            { value: 'dark', label: S.dark, note: S.darkNote },
            { value: 'light', label: S.light },
          ]}
        />
        <Slider label={S.opacity} min={opLo} max={opHi} step={0.05} value={s.hudOpacity} onChange={(hudOpacity) => set({ hudOpacity })} />
        <Switch label={S.auto} checked={s.hudAuto} onChange={(hudAuto) => set({ hudAuto })} />
      </section>

      <section class="ll-section">
        <h3>{S.gore}</h3>
        <Choice label={S.gore} value={s.gore} disabled={s.parentalPin !== ''} onChange={(gore) => set({ gore })} options={GORE_OPTIONS} />
        <p class="ll-note">{S.goreText}</p>
        <ParentalLock store={store} />
        <Switch label={S.damageNumbers} checked={s.damageNumbers} onChange={(damageNumbers) => set({ damageNumbers })} />
      </section>

      <section class="ll-section">
        <h3>{S.camera}</h3>
        <Choice
          label={S.camera}
          value={s.cameraMode}
          onChange={(cameraMode) => set({ cameraMode })}
          options={[
            { value: 'perspective', label: S.perspective, note: S.perspectiveNote },
            { value: 'orthographic', label: S.iso, note: S.isoNote },
          ]}
        />
        <Slider label={S.fov} min={fovLo} max={fovHi} step={1} value={s.fov} onChange={(fov) => set({ fov })} />
        <Slider
          label={S.zoom}
          min={zoomLo}
          max={zoomHi}
          step={0.5}
          value={zoomHi + zoomLo - s.zoom}
          onChange={(z) => set({ zoom: zoomHi + zoomLo - z })}
        />
        <Slider label={S.shake} min={0} max={1} step={0.05} value={s.screenShake} onChange={(screenShake) => set({ screenShake })} />
      </section>

      <section class="ll-section">
        <h3>{S.graphics}</h3>
        <Choice
          label={S.graphics}
          value={s.graphics}
          onChange={(graphics) => set({ graphics })}
          options={[
            { value: 'low', label: S.gfxLow },
            { value: 'medium', label: S.gfxMedium },
            { value: 'high', label: S.gfxHigh },
            { value: 'auto', label: S.gfxAuto },
          ]}
        />
        <div class="ll-pin">
          <span class="ll-note">{S.gfxReload}</span>
          {gfxChanged && (
            <button type="button" class="ll-btn" onClick={props.onReload}>
              {S.reload}
            </button>
          )}
        </div>
      </section>

      <section class="ll-section">
        <h3>{S.gameplay}</h3>
        <Switch label={S.nightPause} checked={s.nightPause} onChange={(nightPause) => set({ nightPause })} />
        <p class="ll-note">{S.nightPauseNote}</p>
      </section>

      <button type="button" class="ll-btn primary" onClick={props.onClose}>
        {S.resume}
      </button>
    </div>
  );
}
