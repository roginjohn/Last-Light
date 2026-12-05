import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { EN_MENUS } from '../strings/enMenus';
import { EN_TUTORIAL } from '../strings/enTutorial';

const H = EN_MENUS.help;

function Table({ title, rows }: { title: string; rows: readonly (readonly [string, string])[] }): JSX.Element {
  return (
    <section class="ll-section">
      <h3>{title}</h3>
      <dl class="ll-help">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The one-time Add to Home Screen tip (M2): iPhone Safari only, until dismissed. */
export function HomeScreenTip({ onDismiss }: { onDismiss(): void }): JSX.Element {
  return (
    <aside class="ll-tip" aria-label={H.homeTitle}>
      <div>
        <strong>{H.homeTitle}</strong>
        <p class="ll-note">{H.homeBody}</p>
      </div>
      <button type="button" class="ll-btn" onClick={onDismiss}>
        {H.gotIt}
      </button>
    </aside>
  );
}

/** Help's tutorial row (B59): starts the coach card over, in a game that has the tutorial. */
function Replay({ onReplay }: { onReplay(): void }): JSX.Element {
  const [done, setDone] = useState(false);
  return (
    <section class="ll-section">
      <h3>{EN_TUTORIAL.title}</h3>
      <p class="ll-note" role="status">
        {done ? EN_TUTORIAL.replayed : EN_TUTORIAL.replayNote}
      </p>
      <button
        type="button"
        class="ll-btn"
        onClick={() => {
          onReplay();
          setDone(true);
        }}
      >
        {EN_TUTORIAL.replay}
      </button>
    </section>
  );
}

/** The Help page of the pause menu: the controls for the input in use first, then the other; the tutorial (B59). */
export function Help({ touch, onReplay }: { touch: boolean; onReplay?: (() => void) | undefined }): JSX.Element {
  const keys = <Table key="k" title={H.keyboard} rows={H.keys} />;
  const fingers = <Table key="t" title={H.touch} rows={H.gestures} />;
  return (
    <>
      {touch ? [fingers, keys] : [keys, fingers]}
      {onReplay && <Replay onReplay={onReplay} />}
      <section class="ll-section">
        <h3>{H.homeTitle}</h3>
        <p class="ll-note">{H.homeBody}</p>
      </section>
    </>
  );
}
