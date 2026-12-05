import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { DIFFICULTIES, DIFFICULTY } from '../../core/difficulty';
import { EN_MENUS } from '../strings/enMenus';
import type { MapChoice, RunChoice } from './types';

const S = EN_MENUS.saves;
const DEFAULT: RunChoice = { mode: 'campaign', day: 1, horde: 1, loot: 1, permadeath: false, masts: 5, difficulty: 'normal' };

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

/** The map to start on (B52): each map keeps its own save. */
function MapPicker({ maps, map, pick }: { maps: MapChoice[]; map: string; pick: (id: string) => void }): JSX.Element {
  return (
    <div class="ll-newgame-modes ll-newgame-maps" role="radiogroup" aria-label={S.map}>
      {maps.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={map === m.id}
          class={`ll-btn${map === m.id ? ' primary' : ''}`}
          onClick={() => pick(m.id)}
          data-map={m.id}
        >
          <b>{m.name}</b>
          <small>{m.blurb}</small>
        </button>
      ))}
    </div>
  );
}

/**
 * New game (B39, GAME_PLAN §3): the map (B52), Campaign or Endless at Easy, Normal or Hard (B57), or
 * Custom (day length, horde size, what searches give, how many masts, permadeath), then start over: that map's save is deleted. On
 * another map, this game is saved and kept.
 */
export function NewGameSetup({
  start,
  cancel,
  maps = [],
}: {
  start: (run: RunChoice, map?: string) => void;
  cancel: () => void;
  maps?: MapChoice[];
}): JSX.Element {
  const here = maps.find((m) => m.current)?.id ?? '';
  const [run, setRun] = useState<RunChoice>(DEFAULT);
  const [map, setMap] = useState(here);
  const set = (p: Partial<RunChoice>) => setRun({ ...run, ...p });
  const chosen = maps.find((m) => m.id === map);
  const elsewhere = chosen && !chosen.current;
  return (
    <div class="ll-save-confirm ll-newgame" role="alert">
      {maps.length > 1 && <MapPicker maps={maps} map={map} pick={setMap} />}
      <div class="ll-newgame-modes" role="radiogroup" aria-label={S.newGame}>
        {(['campaign', 'endless', 'custom'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={run.mode === m}
            class={`ll-btn${run.mode === m ? ' primary' : ''}`}
            onClick={() => set(m === 'custom' ? { ...DEFAULT, mode: m, difficulty: undefined } : { ...DEFAULT, mode: m })}
            data-mode={m}
          >
            <b>{S.modes[m]?.[0]}</b>
            <small>{S.modes[m]?.[1]}</small>
          </button>
        ))}
      </div>
      {run.mode !== 'custom' && (
        <div class="ll-newgame-modes ll-newgame-difficulty" role="radiogroup" aria-label={S.difficulty}>
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={run.difficulty === d}
              class={`ll-btn${run.difficulty === d ? ' primary' : ''}`}
              onClick={() => set({ difficulty: d, ...DIFFICULTY[d] })}
              data-difficulty={d}
            >
              <b>{S.difficulties[d][0]}</b>
              <small>{S.difficulties[d][1]}</small>
            </button>
          ))}
        </div>
      )}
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
      <p>{elsewhere ? S.otherMapConfirm(chosen.name, chosen.day) : S.newGameConfirm}</p>
      <div class="ll-save-row">
        <button
          type="button"
          class={`ll-btn ${elsewhere && chosen.day === null ? 'primary' : 'danger'}`}
          onClick={() => (elsewhere ? start(run, map) : start(run))}
          data-start
        >
          {elsewhere && chosen.day === null ? S.start : S.confirm}
        </button>
        <button type="button" class="ll-btn" onClick={cancel}>
          {S.cancel}
        </button>
      </div>
    </div>
  );
}
