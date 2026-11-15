import type { JSX } from 'preact';
import { EN_MENUS } from '../strings/enMenus';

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

/** The Help page of the pause menu: the controls for the input in use first, then the other. */
export function Help({ touch }: { touch: boolean }): JSX.Element {
  const keys = <Table key="k" title={H.keyboard} rows={H.keys} />;
  const fingers = <Table key="t" title={H.touch} rows={H.gestures} />;
  return (
    <>
      {touch ? [fingers, keys] : [keys, fingers]}
      <section class="ll-section">
        <h3>{H.homeTitle}</h3>
        <p class="ll-note">{H.homeBody}</p>
      </section>
    </>
  );
}
