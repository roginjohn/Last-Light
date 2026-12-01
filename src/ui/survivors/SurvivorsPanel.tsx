import type { JSX } from 'preact';
import { EN_SURVIVORS } from '../strings/enSurvivors';
import type { SurvivorCard, SurvivorsView } from './types';
import './survivors.css';

const S = EN_SURVIVORS;

function Card({ c }: { c: SurvivorCard }): JSX.Element {
  return (
    <li class={`ll-surv-card${c.half ? ' half' : ''}`}>
      <span class="ll-surv-avatar" aria-hidden="true">
        {c.name.charAt(0)}
      </span>
      <div>
        <h3>{c.name}</h3>
        <p class="ll-surv-role">
          {c.role} <small>· {c.doing}</small>
        </p>
        <p>{c.does}</p>
        <p class="ll-surv-chips">
          <span class={c.fed ? '' : 'bad'}>{c.fed ? S.chip.fed : S.chip.hungry}</span>
          <span class={c.bed ? '' : 'bad'}>{c.bed ? S.chip.bed : S.chip.noBed}</span>
          {c.injured ? <span class="bad">{c.injured}</span> : null}
          <span>{c.mood}</span>
          {c.half ? <span class="bad">{S.chip.half}</span> : null}
        </p>
      </div>
    </li>
  );
}

/** The Survivors tab (B40, mockup 18): a card per survivor, the caller waiting, and how it works. */
export function SurvivorsPanel({ v, phone = false }: { v: SurvivorsView; phone?: boolean }): JSX.Element {
  return (
    <section class={`ll-surv${phone ? ' phone' : ''}`} aria-label={S.tab}>
      <h2>{v.title}</h2>
      {v.cards.length || v.waiting ? (
        <ul>
          {v.cards.map((c) => (
            <Card key={c.name} c={c} />
          ))}
          {v.waiting ? (
            <li class="ll-surv-card waiting">
              <span class="ll-surv-avatar" aria-hidden="true">
                ?
              </span>
              <div>
                <h3>{v.waiting.title}</h3>
                <p class="ll-surv-role">{v.waiting.where}</p>
                <p>{v.waiting.body}</p>
              </div>
            </li>
          ) : null}
        </ul>
      ) : (
        <p class="ll-surv-empty">{S.empty}</p>
      )}
      <p class="ll-surv-note">{S.note}</p>
    </section>
  );
}
