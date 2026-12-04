import type { JSX } from 'preact';
import { Choice, Slider, Switch } from '../controls';
import { formatHour } from '../hud/clockText';
import { EN_PHOTO as P } from '../strings/enPhoto';
import type { PhotoActions, PhotoLook, PhotoView } from './types';
import './photo.css';

const LOOKS: readonly PhotoLook[] = ['none', 'film', 'mono', 'warm', 'cold', 'night'];

/** Keys a focused slider, menu or chip row uses itself, kept from the game (which would move the camera). */
const OWN_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' ']);

/**
 * Photo mode (B54, mockup 21): the bar across the top, the Camera and Look panel, the rule-of-thirds
 * grid and the shutter bar. Not a dialog: P, G, Enter and WASD still reach the camera while a control
 * has focus (only the keys a slider or chip row uses itself stay with it).
 */
export function PhotoPanel(props: { v: PhotoView; a: PhotoActions; touch: boolean }): JSX.Element {
  const { v, a, touch } = props;
  const keep = (e: KeyboardEvent) => {
    if (OWN_KEYS.has(e.key) && (e.target as Element | null)?.closest('input, select, [role="radiogroup"]')) e.stopPropagation();
  };
  return (
    <div class="ll-photo" role="region" aria-label={P.title}>
      {v.grid && <div class="ll-photo-grid" aria-hidden="true" />}
      <header class="ll-photo-top">
        <strong>{P.title}</strong>
        <span>· {v.paused ? P.paused : P.live} ·</span>
        {!touch && (
          <span>
            <kbd>P</kbd> {P.exit}
          </span>
        )}
        <button type="button" class="ll-photo-close" data-ui-control aria-label={P.close} onClick={() => a.close()}>
          ✕
        </button>
      </header>
      <section class="ll-photo-panel" data-ui-control onKeyDown={keep} onWheel={(e) => e.stopPropagation()}>
        <h3>{P.camera}</h3>
        <Switch label={P.free} checked={v.free} onChange={(free) => a.set({ free })} />
        <Slider label={P.zoom} value={v.zoom} min={0} max={1} step={0.01} onChange={(zoom) => a.set({ zoom })} />
        <Slider label={P.tilt} value={v.tilt} min={0} max={1} step={0.01} onChange={(tilt) => a.set({ tilt })} />
        <Slider label={P.dof} value={v.dof} min={0} max={1} step={0.01} onChange={(dof) => a.set({ dof })} />
        <h3>{P.look}</h3>
        <Choice
          label={P.look}
          value={v.look}
          options={LOOKS.map((l) => ({ value: l, label: P.looks[l] }))}
          onChange={(look) => a.set({ look })}
        />
        <label class="ll-row ll-photo-hour">
          <span>
            {P.hour} <output>{formatHour(v.hour)}</output>
          </span>
          <input
            type="range"
            min={0}
            max={23.75}
            step={0.25}
            value={v.hour}
            onInput={(e) => a.set({ hour: Number((e.currentTarget as HTMLInputElement).value) })}
          />
        </label>
        <Switch label={P.hide} checked={v.hide} onChange={(hide) => a.set({ hide })} />
        <label class="ll-row">
          <span>{P.pose}</span>
          <select value={v.pose} disabled={v.hide} onChange={(e) => a.set({ pose: (e.currentTarget as HTMLSelectElement).value })}>
            {v.poses.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <Switch label={P.frame} checked={v.frame} onChange={(frame) => a.set({ frame })} />
        <p class="ll-photo-hint">{touch ? P.hintTouch(v.free) : P.hintKeys(v.free)}</p>
      </section>
      <footer class="ll-photo-bar" data-ui-control>
        <button type="button" class="ll-photo-grid-btn" aria-pressed={v.grid} onClick={() => a.set({ grid: !v.grid })}>
          {!touch && <kbd>G</kbd>} {P.grid}
        </button>
        <button type="button" class="ll-photo-shutter" aria-label={P.shutter} onClick={() => a.capture()} />
        <span class="ll-photo-cap">
          {!touch && <kbd>Enter</kbd>} {P.capture} · {P.savesPng}
        </span>
        <span class="ll-photo-saved" role="status">
          {v.failed ? P.failed : v.saved ? P.saved(v.saved) : ''}
        </span>
      </footer>
    </div>
  );
}
