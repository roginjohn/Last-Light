import type { JSX } from 'preact';
import type { FishLogView } from '../fishing/types';
import { EN_MENUS } from '../strings/enMenus';

const L = EN_MENUS.fishLog;

/** The fish log (B27; full B43) on the Character page: every kind, how many and the heaviest, hints for the rest, and bottles' lore. */
export function FishLog({ v }: { v: FishLogView }): JSX.Element {
  return (
    <section class="ll-fishlog" aria-label={L.title}>
      <h3>{`${L.title} · ${L.found(v.found, v.total)}`}</h3>
      {v.found === 0 && <p class="ll-note">{L.empty}</p>}
      <ul>
        {v.rows.map((r) => (
          <li key={r.id} class={`${r.rare ? 'rare' : ''}${r.found ? '' : ' unknown'}`}>
            <strong>{r.name}</strong>
            <small>{r.found ? ` · ×${r.count}${r.best ? ` · ${L.best} ${r.best}` : ''}` : ` · ${r.hint}`}</small>
          </li>
        ))}
      </ul>
      {v.lore.length > 0 && (
        <div class="ll-lore">
          {v.lore.map((l) => (
            <p key={l.title}>
              <strong>{l.title}</strong> {l.text}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
