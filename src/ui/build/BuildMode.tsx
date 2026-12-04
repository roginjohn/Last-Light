import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { Feed } from '../hud/Hud';
import { EN } from '../strings/en';
import type { HudStore } from '../store';
import type { BuildView, CostView, PieceView } from './types';
import './build.css';

const B = EN.build;

function Cost({ cost }: { cost: readonly CostView[] }): JSX.Element {
  return (
    <span class="ll-cost">
      {cost.map((k) => (
        <span key={k.item} class={k.have < k.need ? 'short' : ''}>
          {`${k.need} ${k.name.toLowerCase()}`}
        </span>
      ))}
    </span>
  );
}

function Card({ p, selected, onSelect }: { p: PieceView; selected: boolean; onSelect(): void }): JSX.Element {
  return (
    <button
      type="button"
      class={`ll-piece${selected ? ' selected' : ''}${p.affordable ? '' : ' short'}`}
      aria-pressed={selected}
      aria-label={`${p.name}: ${p.cost.map((k) => `${k.need} ${k.name}`).join(', ')}${p.affordable ? '' : ` (${B.reasons.cost})`}`}
      onClick={onSelect}
    >
      <strong>{p.name}</strong>
      <Cost cost={p.cost} />
      <small>{`HP ${p.hp}`}</small>
    </button>
  );
}

type Tab = 'wall' | 'gate' | 'station' | 'trap' | 'power' | 'bed' | 'decor';
/** Lights share the Light & power tab (B23). Garden beds have the Food & water tab (B28), with yard pieces (B42); a piece may name its own tab (B44). */
const tabOf = (p: Pick<PieceView, 'kind' | 'tab'>): Tab => p.tab ?? (p.kind === 'light' ? 'power' : p.kind === 'yard' ? 'bed' : p.kind);

/** The piece carousel: Walls, Gates, Stations (B18), Traps and Light & power (B23), Food & water (B28); the rest of the build menu shows as coming later. */
function Carousel({ v, hud, phone }: { v: BuildView; hud: HudStore; phone: boolean }): JSX.Element {
  const [tab, setTab] = useState<Tab>(tabOf(v.pieces.find((p) => p.id === v.selected) ?? { kind: 'wall' }));
  const a = hud.actions.build;
  return (
    <div class="ll-panel ll-build-bar" data-ui-control>
      <nav class="ll-build-tabs" role="tablist" aria-label={B.title}>
        {(['wall', 'gate', 'station', 'trap', 'power', 'bed', 'decor'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {B.tabs[k]}
          </button>
        ))}
        {!phone &&
          B.later.map((t) => (
            <span key={t} class="later" title={B.soon} aria-disabled="true">
              {t}
            </span>
          ))}
      </nav>
      <div class="ll-build-row">
        <div class="ll-pieces">
          {v.pieces
            .filter((p) => tabOf(p) === tab)
            .map((p) => (
              <Card key={p.id} p={p} selected={p.id === v.selected} onSelect={() => a.select(p.id)} />
            ))}
        </div>
        {phone && (
          <div class="ll-build-act">
            <button type="button" class="ll-btn ll-rot" aria-label={B.rotate} onClick={a.rotate}>
              ↻
            </button>
            <button type="button" class="ll-btn primary ll-ok" aria-label={B.place} disabled={!v.ghost?.ok} onClick={a.place}>
              ✓
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The wall under the ghost: its health, upgrade (with the next tier's cost) and demolish (with the refund). */
function Target({ v, hud }: { v: BuildView; hud: HudStore }): JSX.Element | null {
  const t = v.target;
  if (!t) return null;
  const a = hud.actions.build;
  return (
    <div class="ll-build-target">
      <h3>{t.name}</h3>
      <div class="ll-kv">
        <span>{B.health}</span>
        <b>{`${t.hp} / ${t.max}`}</b>
      </div>
      {t.upgrade ? (
        <>
          <button type="button" class="ll-btn primary" disabled={!!t.upgrade.reason} onClick={a.upgrade}>
            {B.upgradeTo(t.upgrade.name)}
          </button>
          <Cost cost={t.upgrade.cost} />
          {t.upgrade.reason && <p class="ll-note">{t.upgrade.reason}</p>}
        </>
      ) : (
        <p class="ll-note">{B.top}</p>
      )}
      <button type="button" class="ll-btn" disabled={!!t.demolish} onClick={a.demolish}>
        {B.demolish}
      </button>
      <p class="ll-note">{`${B.refund}: ${t.refund.map((r) => `${r.count} ${r.name.toLowerCase()}`).join(', ')}`}</p>
    </div>
  );
}

/** The selected piece: tier, health, cost and what it's for. */
function Selected({ v }: { v: BuildView }): JSX.Element | null {
  const p = v.pieces.find((x) => x.id === v.selected);
  if (!p) return null;
  return (
    <div class="ll-build-target">
      <h3>{p.name}</h3>
      <p class="ll-note">{p.kind === 'station' ? B.station : (B.kinds[p.kind] ?? B.tier(p.tier))}</p>
      <div class="ll-kv">
        <span>{B.health}</span>
        <b>{p.hp}</b>
      </div>
      <div class="ll-kv">
        <span>{B.cost}</span>
        <Cost cost={p.cost} />
      </div>
      <p class="ll-note">{p.description}</p>
    </div>
  );
}

/** The base level and the walls at home against its cap (B51). */
function BaseLevel({ level }: { level: BuildView['level'] }) {
  if (!level) return null;
  return (
    <>
      <div class="ll-kv" data-testid="base-level">
        <span>{B.level}</span>
        <b>{`${level.n} · ${level.name}`}</b>
      </div>
      <div class="ll-kv">
        <span>{B.wallCap}</span>
        <b class={level.walls >= level.cap ? 'warn' : ''}>{`${level.walls} / ${level.cap}`}</b>
      </div>
    </>
  );
}

/**
 * Build mode (B17, mockups 07 and 40). Desktop: the keys panel, the defense panel with the
 * selected piece or the wall under the cursor, and the carousel. Phone: a status pill, Done, the
 * materials, the carousel with ↻ and ✓, and the target's Upgrade / Demolish.
 */
export function BuildMode({ hud, phone }: { hud: HudStore; phone: boolean }): JSX.Element | null {
  const v = hud.build.value;
  if (!v) return null;
  const a = hud.actions.build;
  const slow = v.speed < 1 ? ` · ${B.slow(String(v.speed))}` : '';
  return (
    <div class={`ll-build${phone ? ' phone' : ''}`} aria-label={B.title}>
      <div class="ll-panel ll-build-head" data-ui-control>
        <strong>
          <i class="dot" aria-hidden="true" />
          {B.title + slow}
        </strong>
        {!phone && (
          <span class="ll-build-keys">
            {B.keys.map(([k, what]) => (
              <span key={k}>
                <kbd>{k}</kbd>
                {what}
              </span>
            ))}
          </span>
        )}
        <button type="button" class="ll-btn ll-build-done" onClick={a.toggle}>
          {B.done}
        </button>
      </div>
      <div class="ll-panel ll-build-mats" aria-label={B.cost}>
        {v.materials.map((m) => (
          <span key={m.item}>{`${m.count} ${m.name.toLowerCase()}`}</span>
        ))}
      </div>
      <div class="ll-panel ll-build-side" data-ui-control>
        {v.tonight && (
          <div class="ll-kv">
            <span>{EN.night.tonight}</span>
            <b>{v.tonight}</b>
          </div>
        )}
        <BaseLevel level={v.level} />
        <div class="ll-kv">
          <span>{B.rating}</span>
          <b>{v.rating}</b>
        </div>
        {v.weakest && (
          <div class="ll-kv">
            <span>{B.weakest}</span>
            <b class={v.weakest.pct < 50 ? 'warn' : ''}>{`${v.weakest.side} · ${v.weakest.pct}%`}</b>
          </div>
        )}
        {v.target ? <Target v={v} hud={hud} /> : !phone && <Selected v={v} />}
      </div>
      {v.ghost && (
        <div class={`ll-build-status${v.ghost.ok ? ' ok' : ''}`} role="status">
          {v.ghost.ok ? B.fits : v.ghost.reason}
        </div>
      )}
      <Carousel v={v} hud={hud} phone={phone} />
      <div class="ll-build-feed">
        <Feed hud={hud} />
      </div>
    </div>
  );
}
