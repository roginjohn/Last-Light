import type { JSX } from 'preact';
import { EN_OPENING as O } from '../strings/enOpening';
import type { HudStore } from '../store';
import './opening.css';

/**
 * The intro (B65): 45 seconds made in the engine, captioned, and skipped with one press: any key,
 * button or tap, or the Skip button. The picture is the world behind; this draws the captions, the
 * fades and the first objective card.
 */
export function Intro({ hud }: { hud: HudStore }): JSX.Element | null {
  const v = hud.opening.value;
  if (!v || v.mode !== 'intro') return null;
  const mode = hud.inputMode.value;
  return (
    <div class="ll-intro" data-beat={v.beat} data-still={v.still ? 'true' : 'false'}>
      <div class="ll-intro-black" style={{ opacity: v.black }} />
      <div class="ll-intro-bars" aria-hidden="true" />
      <div class="ll-intro-caption" role="status" aria-live="polite">
        {v.caption && (
          <p>
            {v.speaker && <b>{v.speaker}</b>}
            <span>{v.caption}</span>
          </p>
        )}
      </div>
      {v.card && (
        <section class="ll-intro-card" aria-label={O.card.title}>
          <h2>{O.card.title}</h2>
          <ul>
            {O.card.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" class="ll-btn ll-intro-skip" data-opening="skip" onClick={() => hud.actions.opening.skip()}>
        {O.skip}
        <small>{O.skipHint[mode]}</small>
      </button>
    </div>
  );
}
