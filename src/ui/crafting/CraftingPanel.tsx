import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ItemIcon } from '../inventory/ItemIcon';
import { EN } from '../strings/en';
import type { CraftActions, CraftView, JobView, PartView, RecipeView, TechView } from './types';
import './crafting.css';

const C = EN.craft;

/** What a recipe needs and what Rook has, one tile per part (missing ones in red). */
function Parts({ parts }: { parts: readonly PartView[] }): JSX.Element {
  return (
    <div class="ll-craft-parts">
      {parts.map((p) => (
        <div key={p.item} class={`ll-craft-part${p.have < p.need ? ' short' : ''}`}>
          <ItemIcon item={p.item} category={p.category} size={28} />
          <b>{`${Math.min(p.have, 999)} / ${p.need}`}</b>
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Hold to craft (mockup 39): the button fills while held and letting go pauses, so a stray tap
 * can't craft. Pointer, Enter or Space. Letting go anywhere (or the screen closing) stops it.
 */
function HoldButton({ r, a }: { r: RecipeView; a: CraftActions }): JSX.Element {
  useEffect(() => () => a.hold(null), [r.id]);
  const start = (e: PointerEvent) => {
    if (e.button !== 0 || r.reason) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    a.hold(r.id);
  };
  const stop = () => a.hold(null);
  const key = (e: KeyboardEvent, on: boolean) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (on && !e.repeat && !r.reason) a.hold(r.id);
    if (!on) stop();
  };
  return (
    <button
      type="button"
      class={`ll-btn ll-craft-hold${r.holding ? ' holding' : ''}`}
      disabled={!!r.reason && !r.holding}
      aria-label={`${r.holding ? C.holding : C.hold(r.time)}: ${r.name}`}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onKeyDown={(e) => key(e, true)}
      onKeyUp={(e) => key(e, false)}
    >
      <i style={{ width: `${Math.round(r.progress * 100)}%` }} aria-hidden="true" />
      <span>{r.holding ? C.holding : r.reason ? `${C.hold(r.time)} (${r.reason.toLowerCase()})` : C.hold(r.time)}</span>
    </button>
  );
}

/** The selected recipe: station, stats, parts, then craft (or queue) and Track for a missing part. */
function Detail({ r, a }: { r: RecipeView | null; a: CraftActions }): JSX.Element {
  if (!r) return <p class="ll-note">{C.pick}</p>;
  const missing = r.parts.find((p) => p.item === r.missing);
  return (
    <div class="ll-craft-detail">
      <h3>
        {r.output.count > 1 ? `${r.name} ×${r.output.count}` : r.name}
        <span class="ll-chip">{r.stationName}</span>
      </h3>
      {r.stats.length > 0 ? (
        <p class="ll-craft-stats">
          {r.stats.map((s) => (
            <span key={s.label}>
              {`${s.label} `}
              <b>{s.value}</b>
            </span>
          ))}
        </p>
      ) : (
        <p class="ll-note">{r.output.description}</p>
      )}
      <Parts parts={r.parts} />
      <div class="ll-craft-go">
        {r.station === 'hand' ? (
          <HoldButton r={r} a={a} />
        ) : (
          <button type="button" class="ll-btn ll-craft-hold" disabled={!!r.reason} onClick={() => a.queue(r.id)}>
            <span>{r.reason ? `${C.queue(r.time)} (${r.reason.toLowerCase()})` : C.queue(r.time)}</span>
          </button>
        )}
        {missing && (
          <button type="button" class="ll-btn primary" onClick={() => a.track(missing.item)}>
            {C.track(missing.name)}
          </button>
        )}
      </div>
    </div>
  );
}

function RecipeList({
  v,
  chip,
  setChip,
  selected,
  select,
}: {
  v: CraftView;
  chip: string | null;
  setChip(id: string | null): void;
  selected: string | null;
  select(id: string): void;
}): JSX.Element {
  return (
    <>
      <div class="ll-craft-chips" role="group" aria-label={C.title}>
        {v.chips.map((c) => (
          <button
            key={c.id}
            type="button"
            class={`ll-chip${c.ok ? ' ok' : ' no'}`}
            aria-pressed={chip === c.id}
            onClick={() => setChip(chip === c.id ? null : c.id)}
          >
            {`${c.ok ? '✓' : '✕'} ${c.name}`}
          </button>
        ))}
      </div>
      <ul class="ll-craft-list" aria-label={C.recipes}>
        {v.recipes
          .filter((r) => !chip || r.station === chip)
          .map((r) => (
            <li key={r.id}>
              <button
                type="button"
                class={`ll-craft-row${r.id === selected ? ' selected' : ''}${r.reason ? ' off' : ''}`}
                aria-pressed={r.id === selected}
                onClick={() => select(r.id)}
              >
                <ItemIcon item={r.output.item} category={r.output.category} size={26} />
                <strong>{r.output.count > 1 ? `${r.name} ×${r.output.count}` : r.name}</strong>
                <small>{r.reason ?? r.group}</small>
              </button>
            </li>
          ))}
      </ul>
    </>
  );
}

function Job({ j, a }: { j: JobView; a: CraftActions }): JSX.Element {
  const status = j.blocked ? C.waitingRoom : j.working ? j.stationName : `${C.queued} · ${j.stationName}`;
  return (
    <li class="ll-craft-job">
      <div>
        <strong>{j.name}</strong>
        <small>{status}</small>
        <i
          class="ll-craft-bar"
          role="progressbar"
          aria-label={j.name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(j.progress * 100)}
        >
          <i style={{ width: `${Math.round(j.progress * 100)}%` }} />
        </i>
      </div>
      <button type="button" class="ll-btn" aria-label={`${C.cancel} ${j.name}`} onClick={() => a.cancel(j.station, j.index)}>
        {C.cancel}
      </button>
    </li>
  );
}

function Jobs({ v, a }: { v: CraftView; a: CraftActions }): JSX.Element {
  if (v.jobs.length === 0) return <p class="ll-note">{C.idle}</p>;
  return (
    <ul class="ll-craft-jobs" aria-label={C.working}>
      {v.jobs.map((j) => (
        <Job key={`${j.station}-${j.index}`} j={j} a={a} />
      ))}
    </ul>
  );
}

function TechRow({ t, a }: { t: TechView; a: CraftActions }): JSX.Element {
  return (
    <li class={`ll-craft-tech${t.known ? ' known' : ''}`}>
      <div class="ll-kv">
        <strong>{t.name}</strong>
        {t.known ? (
          <span class="ll-chip ok">{`✓ ${C.known}`}</span>
        ) : (
          <button type="button" class="ll-btn" disabled={!!t.reason} onClick={() => a.learn(t.id)}>
            {C.learn}
          </button>
        )}
      </div>
      <small>{t.description}</small>
      {!t.known && t.cost.length > 0 && <Parts parts={t.cost} />}
      {!t.known && t.reason && <small class="ll-craft-why">{t.reason}</small>}
      {t.unlocks.length > 0 && <small>{C.unlocks(t.unlocks.join(', '))}</small>}
    </li>
  );
}

function Tech({ v, a }: { v: CraftView; a: CraftActions }): JSX.Element {
  return (
    <ul class="ll-craft-techs" aria-label={C.tech}>
      {v.tech.map((t) => (
        <TechRow key={t.id} t={t} a={a} />
      ))}
    </ul>
  );
}

type Pane = 'recipes' | 'working' | 'tech';

/**
 * The Crafting tab (B18, mockups 08 and 39). Desktop: recipes (station chips filter them) · the
 * selected recipe · stations working and the tech tree. Phone: the list (Recipes, Working, Tech)
 * on the left, the selected recipe on the right.
 */
export function CraftingPanel({ v, a, phone }: { v: CraftView; a: CraftActions; phone: boolean }): JSX.Element {
  const [chip, setChip] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(v.recipes.find((r) => !r.reason)?.id ?? v.recipes[0]?.id ?? null);
  const [pane, setPane] = useState<Pane>('recipes');
  const r = v.recipes.find((x) => x.id === selected) ?? null;
  const list = <RecipeList v={v} chip={chip} setChip={setChip} selected={selected} select={setSelected} />;
  if (!phone)
    return (
      <div class="ll-inv-cols ll-craft">
        <section class="ll-inv-card" aria-label={C.recipes}>
          <h3>{C.title}</h3>
          {list}
        </section>
        <section class="ll-inv-card" aria-label={r?.name ?? C.title}>
          <Detail r={r} a={a} />
          <p class="ll-note">{C.help}</p>
        </section>
        <section class="ll-inv-card" aria-label={C.working}>
          <h3>{C.working}</h3>
          <Jobs v={v} a={a} />
          <h3>{C.tech}</h3>
          <Tech v={v} a={a} />
        </section>
      </div>
    );
  const panes: [Pane, string][] = [
    ['recipes', C.recipes],
    ['working', `${C.workingShort} · ${v.jobs.length}`],
    ['tech', C.tech],
  ];
  return (
    <div class="ll-inv-phone ll-craft phone">
      <section class="ll-inv-card ll-inv-main" aria-label={C.recipes}>
        <div class="ll-seg" role="tablist" aria-label={C.title}>
          {panes.map(([p, label]) => (
            <button key={p} type="button" role="tab" aria-selected={pane === p} onClick={() => setPane(p)}>
              {label}
            </button>
          ))}
        </div>
        <div class="ll-inv-scroll">
          {pane === 'recipes' && list}
          {pane === 'working' && <Jobs v={v} a={a} />}
          {pane === 'tech' && <Tech v={v} a={a} />}
        </div>
      </section>
      <section class="ll-inv-card ll-inv-side" aria-label={r?.name ?? C.title}>
        <Detail r={r} a={a} />
      </section>
    </div>
  );
}
