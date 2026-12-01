import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { EN_MENUS } from '../strings/enMenus';
import type { RunChoice } from './types';

const S = EN_MENUS.saves;
const DEFAULT: RunChoice = { mode: 'campaign', day: 1, horde: 1, loot: 1, permadeath: false, masts: 5 };

function Slider({
  label,
  value,
  min,
  max,
  step,
  text,
  set,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  text: string;
  set: (v: number) => void;
}): JSX.Element {
  return (
    <label class="ll-newgame-slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onInput={(e) => set(Number((e.currentTarget as HTMLInputElement).value))}
      />
      <b>{text}</b>
    </label>
  );
}

/**
 * New game (B39, GAME_PLAN §3): Campaign, Endless or Custom (day length, horde size, what searches
 * give, how many masts, permadeath), then start over: this game's save is deleted.
 */
export function NewGameSetup({ start, cancel }: { start: (run: RunChoice) => void; cancel: () => void }): JSX.Element {
  const [run, setRun] = useState<RunChoice>(DEFAULT);
  const set = (p: Partial<RunChoice>) => setRun({ ...run, ...p });
  return (
    <div class="ll-save-confirm ll-newgame" role="alert">
      <div class="ll-newgame-modes" role="radiogroup" aria-label={S.newGame}>
        {(['campaign', 'endless', 'custom'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={run.mode === m}
            class={`ll-btn${run.mode === m ? ' primary' : ''}`}
            onClick={() => set({ ...DEFAULT, mode: m })}
            data-mode={m}
          >
            <b>{S.modes[m]?.[0]}</b>
            <small>{S.modes[m]?.[1]}</small>
          </button>
        ))}
      </div>
      {run.mode === 'custom' && (
        <div class="ll-newgame-custom">
          <Slider label={S.sliders.day} value={run.day} min={0.5} max={2} step={0.25} text={S.times(run.day)} set={(day) => set({ day })} />
          <Slider
            label={S.sliders.horde}
            value={run.horde}
            min={0.5}
            max={2}
            step={0.25}
            text={S.times(run.horde)}
            set={(horde) => set({ horde })}
          />
          <Slider
            label={S.sliders.loot}
            value={run.loot}
            min={0.5}
            max={1.5}
            step={0.25}
            text={S.times(run.loot)}
            set={(loot) => set({ loot })}
          />
          <Slider
            label={S.sliders.masts}
            value={run.masts}
            min={1}
            max={5}
            step={1}
            text={String(run.masts)}
            set={(masts) => set({ masts })}
          />
          <label class="ll-newgame-check">
            <input
              type="checkbox"
              checked={run.permadeath}
              onChange={(e) => set({ permadeath: (e.currentTarget as HTMLInputElement).checked })}
            />
            <span>{S.sliders.permadeath}</span>
          </label>
        </div>
      )}
      <p>{S.newGameConfirm}</p>
      <div class="ll-save-row">
        <button type="button" class="ll-btn danger" onClick={() => start(run)} data-start>
          {S.confirm}
        </button>
        <button type="button" class="ll-btn" onClick={cancel}>
          {S.cancel}
        </button>
      </div>
    </div>
  );
}
