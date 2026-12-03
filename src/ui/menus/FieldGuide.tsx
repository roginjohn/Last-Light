import type { JSX } from 'preact';
import type { FieldGuideView } from '../roster/types';

const dots = (n: number) => '●'.repeat(n) + '○'.repeat(Math.max(0, 3 - n));

/** The field guide (B45, mockup 10): a card per zombie type, its role and counter once met. */
export function FieldGuide({ v }: { v: FieldGuideView }): JSX.Element {
  return (
    <section class="ll-guide" aria-label={v.title}>
      <h3>{`${v.title} · ${v.summary}`}</h3>
      <ul>
        {v.rows.map((r) => (
          <li key={r.id} class={r.met ? '' : 'unknown'} data-zombie={r.id}>
            <div class="ll-guide-head">
              <strong>{r.name}</strong>
              <span class="ll-guide-threat" role="img" aria-label={r.threatLabel}>
                {dots(r.threat)}
              </span>
            </div>
            <p>{r.role}</p>
            {r.met && (
              <p class="ll-guide-counter">
                <b>{`${v.counterLabel}: `}</b>
                {r.counter}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
