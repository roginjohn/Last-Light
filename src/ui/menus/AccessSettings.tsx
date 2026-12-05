import type { JSX } from 'preact';
import type { ColorVision } from '../../core/settings';
import { Choice, Slider, Switch } from '../controls';
import { EN_MENUS } from '../strings/enMenus';
import type { SettingsStore } from '../store';

const A = EN_MENUS.access;
const SCALES = ['1', '1.15', '1.3', '1.5'] as const;

/**
 * The Accessibility page of the pause menu (B56, GAME_PLAN §18): text size, reduced motion and
 * screen shake, reduced flashing, colour-blind cues and subtitles for sounds. Each applies at once.
 */
export function AccessSettings({ store }: { store: SettingsStore }): JSX.Element {
  const s = store.settings.value;
  const set = store.update;
  const scale = SCALES.reduce(
    (best, v) => (Math.abs(Number(v) - s.textScale) < Math.abs(Number(best) - s.textScale) ? v : best),
    SCALES[0],
  );
  return (
    <section class="ll-section">
      <h3>{A.text}</h3>
      <Choice
        label={A.text}
        value={scale}
        onChange={(v) => set({ textScale: Number(v) })}
        options={SCALES.map((v) => ({ value: v, label: `${Math.round(Number(v) * 100)}%` }))}
      />
      <p class="ll-note">{A.textNote}</p>
      <h3>{A.motion}</h3>
      <Choice
        label={A.motion}
        value={s.reduceMotion}
        onChange={(reduceMotion) => set({ reduceMotion })}
        options={[
          { value: 'auto', label: A.motionAuto, note: A.motionAutoNote },
          { value: 'on', label: A.on },
          { value: 'off', label: A.off },
        ]}
      />
      <p class="ll-note">{A.motionNote}</p>
      <Slider
        label={EN_MENUS.settings.shake}
        min={0}
        max={1}
        step={0.05}
        value={s.screenShake}
        onChange={(screenShake) => set({ screenShake })}
      />
      <Switch label={A.flashing} checked={s.reduceFlashing} onChange={(reduceFlashing) => set({ reduceFlashing })} />
      <p class="ll-note">{A.flashingNote}</p>
      <h3>{A.vision}</h3>
      <Choice<ColorVision>
        label={A.vision}
        value={s.colorVision}
        onChange={(colorVision) => set({ colorVision })}
        options={[
          { value: 'off', label: A.visionOff },
          { value: 'redgreen', label: A.redGreen },
          { value: 'blueyellow', label: A.blueYellow },
        ]}
      />
      <p class="ll-note">{A.visionNote}</p>
      <Switch label={A.subtitles} checked={s.subtitles} onChange={(subtitles) => set({ subtitles })} />
      <p class="ll-note">{A.subtitlesNote}</p>
    </section>
  );
}
