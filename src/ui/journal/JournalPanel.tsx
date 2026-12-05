import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { EN_JOURNAL } from '../strings/enJournal';
import type { ChallengeCard, JournalActions, JournalRow, JournalView, LookCard } from './types';
import './journal.css';

const S = EN_JOURNAL;
type CTab = 'daily' | 'weekly' | 'rewards';

function Challenge({ c }: { c: ChallengeCard }): JSX.Element {
  const share = Math.min(1, c.progress / c.target);
  return (
    <li class={`ll-ch${c.done ? ' done' : ''}`} data-challenge={c.id}>
      <div>
        <h4>
          {c.text}
          {c.done ? ' ✓' : ''}
        </h4>
        <div class="ll-ch-bar" role="progressbar" aria-label={c.text} aria-valuemin={0} aria-valuemax={c.target} aria-valuenow={c.progress}>
          <span style={{ width: `${share * 100}%` }} />
        </div>
        <small>
          {c.progress} / {c.target}
        </small>
      </div>
      <p class="ll-ch-reward">
        <small>{c.done ? S.claimed : S.rewardLabel}</small>
        <b>
          {c.reward}
          {c.done ? ' ✓' : ''}
        </b>
      </p>
    </li>
  );
}

function Look({ l, a }: { l: LookCard; a: JournalActions }): JSX.Element {
  const wearable = l.owned && l.slot !== 'paint';
  return (
    <li class={`ll-look${l.owned ? '' : ' locked'}`} data-look={l.id}>
      <span class="ll-look-swatch" style={{ background: l.color }} aria-hidden="true" />
      <div>
        <h4>{l.name}</h4>
        <small>
          {S.slots[l.slot]} · {l.owned ? (l.slot === 'paint' ? S.paintNote : S.owned) : S.lockedLook}
        </small>
      </div>
      {wearable ? (
        <button
          type="button"
          class={`ll-panel${l.worn ? ' on' : ''}`}
          aria-pressed={l.worn}
          onClick={() => a.wear(l.slot as 'rook' | 'scout', l.worn ? null : l.id)}
        >
          {l.worn ? S.takeOff : S.wear}
        </button>
      ) : null}
    </li>
  );
}

function Page({ row }: { row: JournalRow }): JSX.Element {
  return (
    <div class="ll-jr-page" aria-live="polite">
      {row.locked ? <p class="ll-jr-gap">{S.lockedPage}</p> : null}
      {row.entries.map((e) =>
        e.found ? (
          <article key={e.id} class="ll-jr-note" data-entry={e.id}>
            <h3>{e.title}</h3>
            <p class="ll-jr-text">{e.text}</p>
            <p class="ll-jr-by">
              {e.by ? S.by(e.by) : ''} {e.day ? <small>{e.day}</small> : null}
            </p>
            {e.clue ? <p class="ll-jr-clue">{e.clue}</p> : null}
          </article>
        ) : (
          <p key={e.id} class="ll-jr-gap">
            <b>{e.title}</b> · {S.notFound}
          </p>
        ),
      )}
      {row.note ? <p class="ll-jr-note-line">{row.note}</p> : null}
    </div>
  );
}

/** The Journal tab (B53, mockup 22): the sets found and Rook's own pages, and the day's and week's challenges. */
export function JournalPanel({ v, a, phone = false }: { v: JournalView; a: JournalActions; phone?: boolean }): JSX.Element {
  const rows = v.groups.flatMap((g) => g.rows);
  const [pick, setPick] = useState<string>(rows.find((r) => !r.locked && r.entries.some((e) => e.found))?.id ?? rows[0]?.id ?? '');
  const [ctab, setCtab] = useState<CTab>('daily');
  const row = rows.find((r) => r.id === pick) ?? rows[0];
  const c = v.challenges;
  return (
    <section class={`ll-jr${phone ? ' phone' : ''}`} aria-label={S.tab}>
      <div class="ll-jr-book">
        <nav class="ll-jr-list" aria-label={v.title}>
          <h2>{v.title}</h2>
          {v.groups.map((g) => (
            <div key={g.heading} role="group" aria-label={g.heading}>
              <h3>{g.heading}</h3>
              {g.rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  data-row={r.id}
                  class={`${r.id === row?.id ? 'active' : ''}${r.locked ? ' locked' : ''}${r.done ? ' done' : ''}`}
                  aria-pressed={r.id === row?.id}
                  onClick={() => setPick(r.id)}
                >
                  <span>{r.name}</span>
                  <small>{r.count}</small>
                </button>
              ))}
            </div>
          ))}
        </nav>
        {row ? <Page row={row} /> : null}
      </div>
      <div class="ll-jr-ch">
        <header>
          <h2>{S.challenges}</h2>
          <div role="tablist">
            {(['daily', 'weekly', 'rewards'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={ctab === t}
                class={ctab === t ? 'active' : ''}
                onClick={() => setCtab(t)}
              >
                {S.ctabs[t]}
              </button>
            ))}
          </div>
        </header>
        {ctab === 'rewards' ? (
          <ul class="ll-looks">
            {c.looks.map((l) => (
              <Look key={l.id} l={l} a={a} />
            ))}
          </ul>
        ) : (
          <>
            <p class="ll-ch-reset">{ctab === 'daily' ? c.resets : c.weekResets}</p>
            <ul class="ll-chs">
              {(ctab === 'daily' ? c.daily : c.weekly).map((x) => (
                <Challenge key={x.id} c={x} />
              ))}
            </ul>
            {ctab === 'daily' ? (
              <>
                <h3 class="ll-ch-week">{S.thisWeek}</h3>
                <ul class="ll-chs">
                  {c.weekly.map((x) => (
                    <Challenge key={x.id} c={x} />
                  ))}
                </ul>
              </>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
