import type { JSX } from 'preact';
import type { HudStore } from '../store';
import { EN_TUTORIAL as T } from '../strings/enTutorial';
import './coach.css';

/** `{E}` → the key in use (rebinding, gamepad: B56), as a key cap. */
function withKeys(text: string, labels: Readonly<Record<string, string>>): (string | JSX.Element)[] {
  return text.split(/(\{[^}]+\})/).map((part, i) => {
    const m = /^\{(.+)\}$/.exec(part);
    const key = m?.[1];
    return key ? <kbd key={i}>{labels[key] ?? key}</kbd> : part;
  });
}

/**
 * The tutorial's coach card (B59; Tutorial 2.0, B65): the day and step, what to do now in words for
 * the input in use, how far along a step with several parts is, and a Skip button. Loads with the
 * tutorial; hidden once it's done.
 */
export function Coach({ hud }: { hud: HudStore }): JSX.Element | null {
  const t = hud.tutorial.value;
  if (!t || t.step === 'done') return null;
  const mode = hud.inputMode.value;
  const which = t.step === 'night' && !t.dark ? 'dusk' : t.step === 'scout' && t.found ? 'scoutFound' : t.step;
  const text = T.steps[which][mode];
  const heading = t.number ? `${T.day(t.day)} · ${T.step(t.number, t.of)}` : t.step === 'night' ? T.test : T.day(t.day);
  return (
    <section class="ll-panel ll-coach" data-step={t.step} aria-label={T.title} aria-live="polite" data-ui-control>
      <header>
        <small>{`${T.title} · ${heading}`}</small>
        <button type="button" class="ll-btn" aria-label={T.skip} onClick={() => hud.actions.tutorial.skip()}>
          {T.skipShort}
        </button>
      </header>
      <p>{withKeys(text, hud.keyLabels.value)}</p>
      {t.partsOf > 1 && <small class="ll-coach-parts">{T.parts(t.parts, t.partsOf)}</small>}
    </section>
  );
}
