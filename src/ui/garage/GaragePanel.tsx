import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { EN_GARAGE } from '../strings/enGarage';
import type { GarageActions, GarageChoice, GarageSlotView, GarageVehicleView, GarageView } from './types';
import './garage.css';

const G = EN_GARAGE;

/** Three bars: as many filled as the part's quality, coloured by the wear left. */
function Bars({ quality, wear }: { quality: number; wear: number }): JSX.Element {
  const tone = wear >= 0.6 ? 'good' : wear >= 0.3 ? 'worn' : 'bad';
  return (
    <span class="ll-garage-bars" role="img" aria-label={`Quality ${quality} of 3, ${Math.round(wear * 100)}%`}>
      {[1, 2, 3].map((i) => (
        <i key={i} class={i <= quality ? tone : ''} />
      ))}
    </span>
  );
}

function Slot({ s, on, pick }: { s: GarageSlotView; on: boolean; pick(): void }): JSX.Element {
  const cls = [
    'll-garage-slot',
    s.part ? 'filled' : 'empty',
    s.locked ? 'locked' : '',
    s.required && !s.part ? 'needed' : '',
    on ? 'on' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" class={cls} aria-pressed={on} onClick={pick} data-slot={s.id}>
      <b>{s.name}</b>
      <span>{s.part ?? s.detail}</span>
      {s.part && <small>{s.detail}</small>}
      {s.part && <Bars quality={s.quality} wear={s.wear} />}
      {s.working !== null && <i class="ll-garage-working" style={{ width: `${Math.round(s.working * 100)}%` }} aria-hidden="true" />}
    </button>
  );
}

function Choice({ c, fit, label }: { c: GarageChoice; fit(): void; label: string }): JSX.Element {
  return (
    <li class="ll-garage-choice">
      <div>
        <b>
          {c.name}
          {c.count > 1 ? ` ×${c.count}` : ''}
        </b>
        <span>{c.detail}</span>
      </div>
      <Bars quality={c.quality} wear={c.wear} />
      <button type="button" class="ll-btn primary" disabled={!!c.reason} onClick={fit} data-fit={c.item}>
        {c.reason ?? label}
      </button>
    </li>
  );
}

/** What can be done with the picked slot: fit one of the parts on hand, or take the part off. */
function SlotActions({
  veh,
  s,
  a,
  times,
  away,
  cost,
}: {
  veh: GarageVehicleView;
  s: GarageSlotView;
  a: GarageActions;
  times: [number, number, number];
  away: boolean;
  cost: string;
}): JSX.Element {
  if (s.part)
    return (
      <div class="ll-garage-actions">
        <button type="button" class="ll-btn" disabled={!!s.removeReason} onClick={() => a.remove(veh.uid, s.id)} data-remove={s.id}>
          {s.removeReason ?? G.remove(times[1])}
        </button>
        {s.repairReason !== undefined && (
          <button type="button" class="ll-btn" disabled={!!s.repairReason} onClick={() => a.repair(veh.uid, s.id)} data-repair={s.id}>
            {s.repairReason ?? G.repair(times[2], cost)}
          </button>
        )}
      </div>
    );
  if (s.choices.length === 0) return <p class="ll-note">{away ? G.away : G.noParts}</p>;
  return (
    <ul class="ll-garage-choices">
      {s.choices.map((c) => (
        <Choice key={c.item} c={c} label={G.fit(times[0])} fit={() => a.install(veh.uid, s.id, c.item)} />
      ))}
    </ul>
  );
}

/** Paint, decal and name (B49): pick a colour and a decal, repaint (a paint can); rename (free). */
function Looks({ veh, a }: { veh: GarageVehicleView; a: GarageActions }): JSX.Element | null {
  const L = veh.looks;
  const [paint, setPaint] = useState<string | null>(null);
  const [decal, setDecal] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (!L) return null;
  const p = paint ?? L.paint,
    d = decal ?? L.decal;
  const same = p === L.paint && d === L.decal;
  const rename = () => void (name?.trim() && a.name(veh.uid, name.trim()));
  return (
    <section class="ll-garage-looks">
      <button type="button" class="ll-btn ll-garage-looks-toggle" aria-expanded={open} onClick={() => setOpen(!open)} data-looks>
        {G.looks} {open ? '▾' : '▸'}
      </button>
      {open && (
        <>
          <p class="ll-eyebrow">{G.paint}</p>
          <div class="ll-garage-swatches" role="radiogroup" aria-label={G.paint}>
            {L.paints.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === p}
                aria-label={x.name}
                title={x.name}
                class={`ll-garage-swatch${x.id === p ? ' on' : ''}${x.color ? '' : ' factory'}`}
                style={x.color ? { background: x.color } : undefined}
                onClick={() => setPaint(x.id)}
                data-paint={x.id}
              />
            ))}
          </div>
          <p class="ll-eyebrow">{G.decal}</p>
          <div class="ll-garage-decals" role="radiogroup" aria-label={G.decal}>
            {L.decals.map((x) => (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={x.id === d}
                class={`ll-btn${x.id === d ? ' primary' : ''}`}
                onClick={() => setDecal(x.id)}
                data-decal={x.id}
              >
                {x.name}
              </button>
            ))}
          </div>
          <button type="button" class="ll-btn primary" disabled={same || !!L.why} onClick={() => a.look(veh.uid, p, d)} data-look>
            {same ? G.same : (L.why ?? G.apply(L.cost))}
          </button>
          <form
            class="ll-garage-name"
            onSubmit={(e) => {
              e.preventDefault();
              rename();
            }}
          >
            <label>
              {G.nameLabel}
              <input type="text" maxLength={20} value={name ?? veh.name} onInput={(e) => setName(e.currentTarget.value)} data-name-input />
            </label>
            <button type="button" class="ll-btn" disabled={!name?.trim() || name.trim() === veh.name} onClick={rename} data-rename>
              {G.rename}
            </button>
          </form>
        </>
      )}
    </section>
  );
}

/**
 * The Garage tab (B34, mockup 25): the vehicles at home as tabs, the picked one's part slots (quality
 * bars, wear colours, empty slots dashed), its stats and what it still needs; pick a slot to fit a part
 * you have or take one off. The lift works one job at a time, shown with its time left.
 */
export function GaragePanel({ v, a, phone }: { v: GarageView; a: GarageActions; phone: boolean }): JSX.Element {
  const [uid, setUid] = useState<number | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const veh = v.vehicles.find((x) => x.uid === uid) ?? v.vehicles[0];
  const picked = veh?.slots.find((s) => s.id === slot) ?? null;
  return (
    <section class={`ll-garage${phone ? ' phone' : ''}`} aria-label={G.heading}>
      <p class="ll-eyebrow">{G.heading}</p>
      {v.vehicles.length > 0 && (
        <div class="ll-garage-tabs" role="tablist">
          {v.vehicles.map((x) => (
            <button
              key={x.uid}
              type="button"
              role="tab"
              aria-selected={x.uid === veh?.uid}
              class={x.uid === veh?.uid ? 'on' : ''}
              onClick={() => {
                setUid(x.uid);
                setSlot(null);
              }}
            >
              <b>{x.kind === x.name ? x.kind : `${x.kind} · ${x.name}`}</b>
              <span>{x.sub}</span>
            </button>
          ))}
        </div>
      )}
      {v.starts.map((s) => (
        <button key={s.frame} type="button" class="ll-btn ll-garage-start" disabled={!!s.reason} onClick={() => a.start(s.frame)}>
          {s.reason ? `${s.label} (${s.reason.toLowerCase()})` : s.label}
        </button>
      ))}
      {v.empty && <p class="ll-garage-empty">{v.empty}</p>}
      {veh && (
        <div class="ll-garage-body">
          <p class="ll-eyebrow ll-garage-title">{veh.title}</p>
          <div class="ll-garage-slots">
            {veh.slots.map((s) => (
              <Slot key={s.id} s={s} on={s.id === picked?.id} pick={() => setSlot(s.id === picked?.id ? null : s.id)} />
            ))}
          </div>
          {v.job && (
            <div class="ll-garage-job">
              <span>{v.job.label}</span>
              <i style={{ width: `${Math.round(v.job.progress * 100)}%` }} aria-hidden="true" />
              <button type="button" class="ll-btn" onClick={() => a.cancel()}>
                {G.cancel}
              </button>
            </div>
          )}
          {picked ? (
            <SlotActions veh={veh} s={picked} a={a} times={v.times} away={v.away} cost={v.repairCost} />
          ) : (
            <p class="ll-note">{G.pick}</p>
          )}
          <dl class="ll-garage-stats">
            {veh.stats.map((s) => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd class={s.warn ? 'warn' : ''}>{s.value}</dd>
              </div>
            ))}
          </dl>
          <p class={`ll-garage-status${veh.ready ? ' ready' : ''}`}>{veh.status}</p>
          {veh.hauls && (
            <div class="ll-garage-hauls">
              {veh.hauls.map((h) => (
                <button
                  key={h.launch}
                  type="button"
                  class="ll-btn"
                  disabled={h.here}
                  onClick={() => a.haul(veh.uid, h.launch)}
                  data-haul={h.launch}
                >
                  {h.label}
                </button>
              ))}
            </div>
          )}
          <Looks key={veh.uid} veh={veh} a={a} />
          <p class="ll-garage-note">{v.note}</p>
        </div>
      )}
    </section>
  );
}
