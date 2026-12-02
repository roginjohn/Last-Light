import type { JSX } from 'preact';
import { ItemIcon } from '../inventory/ItemIcon';
import { EN_TRADER } from '../strings/enTrader';
import type { TradeRow, TraderActions, TraderView } from './types';
import './trader.css';

const T = EN_TRADER;

function Row({ r, a }: { r: TradeRow; a: TraderActions }): JSX.Element {
  return (
    <li class="ll-trade-row" data-offer={r.id}>
      <span class="ll-trade-side">
        <ItemIcon item={r.give.item} category={r.give.category} size={28} />
        {r.give.count} {r.give.name}
      </span>
      <span class="ll-trade-arrow" aria-hidden="true">
        →
      </span>
      <span class="ll-trade-side">
        <ItemIcon item={r.get.item} category={r.get.category} size={28} />
        <span>
          {r.rare ? <small class="ll-trade-rare">{T.rare}</small> : null}
          {r.get.count} {r.get.name}
        </span>
      </span>
      <button
        type="button"
        class="ll-btn"
        disabled={!r.enabled}
        onClick={() => a.trade(r.id)}
        aria-label={`${r.button}: ${r.give.count} ${r.give.name} for ${r.get.count} ${r.get.name}`}
      >
        {r.button}
      </button>
    </li>
  );
}

/** The Trader tab (B41, mockup 19): Mack's offers, his trust, and why there's a trader at all. */
export function TraderPanel({ v, a, phone = false }: { v: TraderView; a: TraderActions; phone?: boolean }): JSX.Element {
  return (
    <section class={`ll-trader${phone ? ' phone' : ''}`} aria-label={T.tab}>
      <h2>{v.heading}</h2>
      <header>
        <div>
          <h3>{v.name}</h3>
          <span class="ll-trust" role="img" aria-label={v.trustLine}>
            {[1, 2, 3, 4, 5].map((i) => (
              <i key={i} class={i <= v.trust ? 'on' : ''} />
            ))}
          </span>
          <small>{v.trustLine}</small>
        </div>
        <small>{v.leaves}</small>
      </header>
      <ul>
        {v.rows.map((r) => (
          <Row key={r.id} r={r} a={a} />
        ))}
      </ul>
      <p class="ll-trader-note">
        <strong>{T.whyTitle}</strong> {T.why}
      </p>
    </section>
  );
}
