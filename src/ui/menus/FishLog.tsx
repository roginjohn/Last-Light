import type { JSX } from 'preact';
import type { FishLogView } from '../fishing/types';
import { EN_MENUS } from '../strings/enMenus';

const L = EN_MENUS.fishLog;

/** The fish log (B27) on the Character page: each kind caught, how many, and the heaviest. */
export function FishLog({ v }: { v: FishLogView }): JSX.Element {
  return (
    <section class="ll-fishlog" aria-label={L.title}>
      <h3>{`${L.title} · ${L.found(v.found, v.total)}`}</h3>
      {v.rows.length === 0 ? (
        <p class="ll-note">{L.empty}</p>
      ) : (
        <ul>
          {v.rows.map((r) => (
            <li key={r.id} class={r.rare ? 'rare' : ''}>
              <strong>{r.name}</strong>
              <small>{` · ×${r.count}${r.best ? ` · ${L.best} ${r.best}` : ''}`}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
