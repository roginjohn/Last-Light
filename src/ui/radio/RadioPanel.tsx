import type { JSX } from 'preact';
import { EN_RADIO } from '../strings/enRadio';
import type { RadioCard, RadioView } from './types';
import './radio.css';

const R = EN_RADIO;

const Icon: Record<RadioCard['kind'], JSX.Element> = {
  weather: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="9" r="4" fill="#e8b04b" />
      <path d="M7 19h10a4 4 0 0 0 0-8 5 5 0 0 0-9.5 1.5A3.3 3.3 0 0 0 7 19Z" fill="#b9c2c6" />
    </svg>
  ),
  drop: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" fill="#b8804a" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" fill="none" stroke="#7a5233" stroke-width="1.4" />
    </svg>
  ),
  outage: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M13 2 5 14h6l-2 8 10-13h-6l2-7Z" fill="#e8b04b" />
      <path d="M3 21 21 3" stroke="#b9473e" stroke-width="2" />
    </svg>
  ),
  tide: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 15c3-3 5-3 8 0s5 3 8 0 3-2 4-2v5H2Z" fill="#8e9f7a" />
      <path d="M2 11c3-3 5-3 8 0s5 3 8 0" fill="none" stroke="#b9473e" stroke-width="1.6" stroke-dasharray="2 2" />
    </svg>
  ),
  horde: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="4" width="12" height="13" rx="4" fill="#8e9f7a" />
      <rect x="8.5" y="9" width="2.5" height="2.5" fill="#2b2f2a" />
      <rect x="13" y="9" width="2.5" height="2.5" fill="#2b2f2a" />
      <rect x="9" y="17" width="6" height="3" rx="1" fill="#6f7d60" />
    </svg>
  ),
  distress: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="7" r="3" fill="#c9a27a" />
      <path d="M6 20c0-4 3-7 6-7s6 3 6 7Z" fill="#7c6a55" />
      <path d="M18 4l2-2M19 8h3" stroke="#e8761c" stroke-width="1.6" stroke-linecap="round" />
    </svg>
  ),
  trader: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 9h18l-2 9H5Z" fill="#b8804a" />
      <path d="M4 9 7 4h10l3 5" fill="#5e7f48" />
      <circle cx="8" cy="20" r="1.6" fill="#3a332d" />
      <circle cx="16" cy="20" r="1.6" fill="#3a332d" />
    </svg>
  ),
  rescue: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21V9" stroke="#5e6a72" stroke-width="2" />
      <path d="M6 7a8 8 0 0 1 12 0M8.5 9.5a4.5 4.5 0 0 1 7 0" fill="none" stroke="#e8761c" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="12" cy="9" r="1.6" fill="#e8761c" />
    </svg>
  ),
};

function Dots({ n, of, label }: { n: number; of: number; label: string }): JSX.Element {
  return (
    <span class="ll-dots" role="img" aria-label={`${label} ${n} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} class={i < n ? 'on' : ''} />
      ))}
    </span>
  );
}

function Card({ c }: { c: RadioCard }): JSX.Element {
  return (
    <li class={`ll-radio-card ${c.kind}`}>
      <span class="ll-radio-icon">{Icon[c.kind]}</span>
      <div class="ll-radio-text">
        <h3>{c.title}</h3>
        <p>{c.body}</p>
        {c.forecast && (
          <ol class="ll-forecast" aria-label="Forecast">
            {c.forecast.map((f) => (
              <li key={f.day} class={f.id}>
                <small>{f.day}</small>
                <b>{f.name}</b>
              </li>
            ))}
          </ol>
        )}
        {c.effects && c.effects.length > 0 && (
          <dl class="ll-weather-effects" aria-label={R.weather.effectsTitle}>
            {c.effects.map((f) => (
              <div key={f.id} class={f.id}>
                <dt>{f.label}</dt>
                <dd class={f.good ? 'good' : 'bad'}>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {c.note && <p class="ll-weather-note">{c.note}</p>}
      </div>
      <div class="ll-radio-when">
        <small>{c.whenLabel}</small>
        <b class={c.kind === 'horde' ? 'alarm' : ''}>{c.when}</b>
        {c.danger > 0 && (
          <span class="ll-danger">
            <small>{R.danger}</small>
            <Dots n={c.danger} of={3} label={R.danger} />
          </span>
        )}
      </div>
    </li>
  );
}

/**
 * The Radio tab (B25, mockup 19): the bench's display (frequency, signal) and this morning's
 * messages as cards, then the channels still dark (relay masts, later).
 */
export function RadioPanel({ v, phone }: { v: RadioView; phone: boolean }): JSX.Element {
  return (
    <section class={`ll-radio${phone ? ' phone' : ''}`} aria-label={v.heading}>
      <p class="ll-eyebrow">{v.heading}</p>
      <div class="ll-radio-display">
        <div>
          <small>{R.tuned}</small>
          <strong>{v.frequency}</strong>
        </div>
        <svg class="ll-wave" viewBox="0 0 200 24" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 12 Q 12.5 0 25 12 T 50 12 T 75 12 T 100 12 T 125 12 T 150 12 T 175 12 T 200 12" />
        </svg>
        <div class="ll-signal">
          <small>{R.signal}</small>
          <Dots n={v.signal} of={4} label={R.signal} />
        </div>
      </div>
      {v.empty ? (
        <p class="ll-radio-empty">{v.empty}</p>
      ) : (
        <ol class="ll-radio-cards">
          {v.cards.map((c, i) => (
            <Card key={`${c.kind}-${i}`} c={c} />
          ))}
          <li class="ll-radio-card locked">
            <span class="ll-radio-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <rect x="6" y="11" width="12" height="9" rx="2" fill="#c3c0b8" />
                <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="#c3c0b8" stroke-width="2" />
              </svg>
            </span>
            <div class="ll-radio-text">
              <h3>{R.locked.title}</h3>
              <p>{R.locked.body}</p>
            </div>
          </li>
        </ol>
      )}
    </section>
  );
}
