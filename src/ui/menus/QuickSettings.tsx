import type { JSX } from 'preact';
import { SETTING_RANGES, type GoreLevel } from '../../core/settings';
import { Choice, Slider, Switch } from '../controls';
import { EN_MENUS } from '../strings/enMenus';
import { EN_HINTS } from '../strings/enTutorial';
import type { SettingsStore } from '../store';
import { ParentalLock } from './ParentalLock';

const S = EN_MENUS.settings;

export const GORE_OPTIONS = [
  { value: 'off', label: S.goreOff, note: S.goreOffNote },
  { value: 'low', label: S.goreLow, note: S.goreLowNote },
  { value: 'full', label: S.goreFull, note: S.goreFullNote },
] as const satisfies readonly { value: GoreLevel; label: string; note: string }[];

export interface QuickSettingsProps {
  store: SettingsStore;
  /** The graphics tier the game is running with now ("auto" resolved). */
  activeGraphics: string;
  onReload(): void;
}

/**
 * Quick settings (mockup 16, GAME_PLAN "Quick settings"): the Settings page of the pause menu.
 * HUD theme and opacity, blood, camera (including turning), graphics tier, battery saver, night
 * pause. Every change applies and saves at once (graphics after a reload).
 */
export function QuickSettings(props: QuickSettingsProps): JSX.Element {
  const { store } = props;
  const s = store.settings.value;
  const set = store.update;
  const [fovLo, fovHi] = SETTING_RANGES.fov;
  const [zoomLo, zoomHi] = SETTING_RANGES.zoom;
  const [opLo, opHi] = SETTING_RANGES.hudOpacity;
  const gfxChanged = s.graphics !== 'auto' && s.graphics !== props.activeGraphics;
  return (
    <>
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
        <h3>{S.audio}</h3>
        <Slider label={S.master} min={0} max={1} step={0.05} value={s.masterVolume} onChange={(masterVolume) => set({ masterVolume })} />
        <Slider label={S.music} min={0} max={1} step={0.05} value={s.musicVolume} onChange={(musicVolume) => set({ musicVolume })} />
        <Slider label={S.effects} min={0} max={1} step={0.05} value={s.sfxVolume} onChange={(sfxVolume) => set({ sfxVolume })} />
        <Slider
          label={S.ambience}
          min={0}
          max={1}
          step={0.05}
          value={s.ambienceVolume}
          onChange={(ambienceVolume) => set({ ambienceVolume })}
        />
        <Slider label={S.uiSounds} min={0} max={1} step={0.05} value={s.uiVolume} onChange={(uiVolume) => set({ uiVolume })} />
        <Switch label={S.muteBackground} checked={s.muteInBackground} onChange={(muteInBackground) => set({ muteInBackground })} />
        <p class="ll-note">{S.audioNote}</p>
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
        <div class="ll-field">
          <span>{S.cameraTurn}</span>
          <Choice
            label={S.cameraTurn}
            value={s.cameraTurn}
            onChange={(cameraTurn) => set({ cameraTurn })}
            options={[
              { value: 'snap', label: S.snap },
              { value: 'free', label: S.free },
            ]}
          />
        </div>
        <Slider label={S.fov} min={fovLo} max={fovHi} step={1} value={s.fov} onChange={(fov) => set({ fov })} />
        <Slider
          label={S.zoom}
          min={zoomLo}
          max={zoomHi}
          step={0.5}
          value={zoomHi + zoomLo - s.zoom}
          onChange={(z) => set({ zoom: zoomHi + zoomLo - z })}
        />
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
        <Switch label={S.batterySaver} checked={s.batterySaver} onChange={(batterySaver) => set({ batterySaver })} />
      </section>

      <section class="ll-section">
        <h3>{S.gameplay}</h3>
        <Switch label={S.nightPause} checked={s.nightPause} onChange={(nightPause) => set({ nightPause })} />
        <p class="ll-note">{S.nightPauseNote}</p>
        <Switch label={S.infection} checked={s.infection} onChange={(infection) => set({ infection })} />
        <p class="ll-note">{S.infectionNote}</p>
        <Switch label={S.quickFish} checked={s.quickFish} onChange={(quickFish) => set({ quickFish })} />
        <p class="ll-note">{S.quickFishNote}</p>
        <Switch label={EN_HINTS.setting} checked={s.hints} onChange={(hints) => set({ hints })} />
        <p class="ll-note">{EN_HINTS.settingNote}</p>
      </section>
    </>
  );
}
