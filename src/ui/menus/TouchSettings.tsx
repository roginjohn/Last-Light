import type { JSX } from 'preact';
import { SETTING_RANGES } from '../../core/settings';
import { Choice, Slider, Switch } from '../controls';
import { EN_MENUS } from '../strings/enMenus';
import type { SettingsStore } from '../store';

const T = EN_MENUS.touchSettings;

/** The Touch controls page of the pause menu (M2, mockup 42): size, handedness, opacity, aim assist, sprint lock. */
export function TouchSettings({ store }: { store: SettingsStore }): JSX.Element {
  const s = store.settings.value;
  const set = store.update;
  const [lo, hi] = SETTING_RANGES.touchOpacity;
  return (
    <section class="ll-section">
      <div class="ll-field">
        <span>{T.size}</span>
        <Choice
          label={T.size}
          value={s.touchSize}
          onChange={(touchSize) => set({ touchSize })}
          options={[
            { value: 'small', label: T.small },
            { value: 'medium', label: T.medium },
            { value: 'large', label: T.large },
          ]}
        />
      </div>
      <div class="ll-field">
        <span>{T.layout}</span>
        <Choice
          label={T.layout}
          value={s.leftHanded ? 'left' : 'right'}
          onChange={(v) => set({ leftHanded: v === 'left' })}
          options={[
            { value: 'right', label: T.right },
            { value: 'left', label: T.left },
          ]}
        />
      </div>
      <Slider label={T.opacity} min={lo} max={hi} step={0.05} value={s.touchOpacity} onChange={(touchOpacity) => set({ touchOpacity })} />
      <Switch label={T.aimAssist} checked={s.aimAssist} onChange={(aimAssist) => set({ aimAssist })} />
      <p class="ll-note">{T.aimAssistNote}</p>
      <Switch label={T.sprintLock} checked={s.sprintLock} onChange={(sprintLock) => set({ sprintLock })} />
      <p class="ll-note">{T.sprintLockNote}</p>
    </section>
  );
}
