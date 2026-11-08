import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useFocusTrap } from '../controls';
import { EN } from '../strings/en';
import type { HudStore } from '../store';
import { ItemIcon } from './ItemIcon';
import type { ContainerName, InventoryAction, SlotView } from './types';

const I = EN.inventory;
type Ref = { c: ContainerName; slot: number };
const same = (a: Ref | null, b: Ref) => !!a && a.c === b.c && a.slot === b.slot;
const slotLabel = (n: number, s: SlotView | null) => `${n + 1}: ${s ? `${s.name}${s.count > 1 ? ` ×${s.count}` : ''}` : I.empty}`;

interface SlotProps {
  r: Ref;
  s: SlotView | null;
  focusable: boolean;
  selected: boolean;
  held: boolean;
  disabled?: boolean;
  label?: string;
  sub?: string;
}

const slotClass = (p: SlotProps) =>
  ['ll-inv-slot', p.s ? '' : 'empty', p.selected ? 'selected' : '', p.held ? 'held' : '', p.label ? 'gear' : ''].filter(Boolean).join(' ');

/** What's drawn inside a slot: icon, the gear label and name, the count, the wear bar. */
function SlotFace({ s, label }: { s: SlotView | null; label?: string | undefined }): JSX.Element {
  return (
    <>
      {s && <ItemIcon item={s.item} category={s.category} size={label ? 28 : 34} />}
      {label && (
        <span>
          <small>{label}</small>
          {s?.name ?? '—'}
        </span>
      )}
      {!label && s && s.count > 1 && <b>{s.count}</b>}
      {s && s.wear >= 0 && (
        <i class="ll-wear">
          <i style={{ width: `${Math.round(s.wear * 100)}%` }} />
        </i>
      )}
    </>
  );
}

function Slot(p: SlotProps): JSX.Element {
  return (
    <button
      type="button"
      class={slotClass(p)}
      data-c={p.r.c}
      data-slot={p.r.slot}
      tabIndex={p.focusable ? 0 : -1}
      disabled={p.disabled}
      aria-label={p.label ? `${p.label}: ${p.s?.name ?? I.empty}` : slotLabel(p.r.slot, p.s)}
      aria-pressed={p.selected}
    >
      <SlotFace s={p.s} label={p.label} />
    </button>
  );
}

function Details({ s, r, send, stash }: { s: SlotView; r: Ref; send: (a: InventoryAction) => void; stash: boolean }): JSX.Element {
  const wearable = s.category === 'weapon' || s.category === 'clothing' || s.category === 'tool';
  const other = r.c === 'backpack' ? (stash ? I.toStash : null) : I.toBackpack;
  return (
    <div class="ll-inv-details" aria-live="polite">
      <h3>{s.name}</h3>
      <span class="ll-tag">{s.category}</span>
      <p class="ll-note">{s.description}</p>
      {s.stats.length > 0 && (
        <dl>
          {s.stats.map((x) => (
            <div key={x.label}>
              <dt>{x.label}</dt>
              <dd>{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div class="ll-pin">
        {wearable && (
          <button type="button" class="ll-btn primary" onClick={() => send({ kind: 'use', from: r.c, slot: r.slot })}>
            {r.c === 'equipment' ? I.takeOff : s.category === 'weapon' ? I.wield : I.wear}
          </button>
        )}
        {other && r.c !== 'equipment' && (
          <button type="button" class="ll-btn" onClick={() => send({ kind: 'quick', from: r.c, slot: r.slot })}>
            {other}
          </button>
        )}
      </div>
      <div class="ll-pin" role="group" aria-label={I.bind}>
        <span class="ll-note">{I.bind}</span>
        {[1, 2, 3, 4, 5].map((k) => (
          <button
            key={k}
            type="button"
            class="ll-btn"
            aria-label={`${I.bind} ${k}`}
            onClick={() => send({ kind: 'bind', key: k, item: s.item })}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The inventory (B13, mockup 08): equipment, the backpack grid and the home stash, with item
 * details. Mouse: drag to move (onto a different item to swap), Shift+click to send to the other
 * side, right-click or double-click to wear/wield. Keyboard: arrows move, Enter picks up and puts
 * down, Shift+Enter sends across, U wears/wields, 1–5 binds to the quickbar. The game keeps running.
 */
export function InventoryScreen({ hud, onClose }: { hud: HudStore; onClose(): void }): JSX.Element | null {
  const view = hud.inventory.value;
  const send = (a: InventoryAction) => hud.actions.inventory(a);
  const trap = useFocusTrap<HTMLDivElement>();
  const [selected, setSelected] = useState<Ref | null>({ c: 'backpack', slot: 0 });
  const [held, setHeld] = useState<Ref | null>(null);
  const [focus, setFocus] = useState<Record<ContainerName, number>>({ backpack: 0, stash: 0, equipment: 0 });
  const drag = useRef<{ from: Ref; x: number; y: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ s: SlotView; x: number; y: number } | null>(null);
  // Start on the first backpack slot rather than the header buttons.
  useEffect(() => trap.ref.current?.querySelector<HTMLElement>('[data-c="backpack"][data-slot="0"]')?.focus(), []);

  const slotAt = (r: Ref): SlotView | null =>
    (r.c === 'backpack' ? view?.backpack[r.slot] : r.c === 'stash' ? view?.stash?.[r.slot] : view?.equipment[r.slot]?.item) ?? null;
  const refOf = (el: EventTarget | null): Ref | null => {
    const b = el instanceof Element ? el.closest<HTMLElement>('[data-c]') : null;
    if (!b || b.hasAttribute('disabled')) return null;
    return { c: b.dataset.c as ContainerName, slot: Number(b.dataset.slot) };
  };
  const moveTo = (from: Ref, to: Ref) => {
    if (!same(from, to)) send({ kind: 'move', from: from.c, fromSlot: from.slot, to: to.c, toSlot: to.slot });
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
      d.moved = true;
      const s = slotAt(d.from);
      if (s) setGhost({ s, x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      setGhost(null);
      if (!d?.moved) return;
      const to = refOf(document.elementFromPoint(e.clientX, e.clientY));
      if (to) {
        moveTo(d.from, to);
        setSelected(to);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  });

  if (!view) return null;
  const stashOpen = !!view.stash && view.stashReachable;

  const onPointerDown = (e: PointerEvent) => {
    const r = refOf(e.target);
    if (!r || e.button !== 0) return;
    if (e.shiftKey) {
      send({ kind: 'quick', from: r.c, slot: r.slot });
      return;
    }
    setSelected(r);
    if (slotAt(r)) drag.current = { from: r, x: e.clientX, y: e.clientY, moved: false };
  };
  const onUse = (e: Event) => {
    const r = refOf(e.target);
    if (!r || !slotAt(r)) return;
    e.preventDefault();
    send({ kind: 'use', from: r.c, slot: r.slot });
  };

  const grids: Record<ContainerName, { size: number; cols: number }> = {
    backpack: { size: view.backpack.length, cols: 4 },
    stash: { size: view.stash?.length ?? 0, cols: 4 },
    equipment: { size: view.equipment.length, cols: 2 },
  };
  const onKeyDown = (e: KeyboardEvent) => {
    trap.onKeyDown(e);
    const r = refOf(e.target);
    if (!r) return;
    const g = grids[r.c];
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: g.cols, ArrowUp: -g.cols }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const next = Math.max(0, Math.min(g.size - 1, r.slot + step));
      setFocus({ ...focus, [r.c]: next });
      setSelected({ c: r.c, slot: next });
      (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-c="${r.c}"][data-slot="${next}"]`)?.focus();
    } else if (actOn(e, r)) e.preventDefault();
  };
  /** Enter picks up / puts down, Shift+Enter sends across, U wears or wields, 1–5 binds. Returns whether the key was used. */
  const actOn = (e: KeyboardEvent, r: Ref): boolean => {
    const s = slotAt(r);
    if (e.key === 'Enter' && e.shiftKey) send({ kind: 'quick', from: r.c, slot: r.slot });
    else if (e.key === 'Enter' || e.key === ' ') {
      if (held) moveTo(held, r);
      setHeld(held || !s ? null : r);
    } else if (e.key.toLowerCase() === 'u') send({ kind: 'use', from: r.c, slot: r.slot });
    else if (/^[1-5]$/.test(e.key) && s) send({ kind: 'bind', key: Number(e.key), item: s.item });
    else return false;
    return true;
  };

  const sel = selected && slotAt(selected);
  const grid = (c: ContainerName, list: readonly (SlotView | null)[], disabled = false) => (
    <div class="ll-inv-grid" role="group" aria-label={c === 'backpack' ? I.backpack : I.stash}>
      {list.map((s, i) => (
        <Slot
          key={i}
          r={{ c, slot: i }}
          s={s}
          focusable={!disabled && focus[c] === i}
          selected={same(selected, { c, slot: i })}
          held={same(held, { c, slot: i })}
          disabled={disabled}
        />
      ))}
    </div>
  );
  const used = (list: readonly (SlotView | null)[]) => list.filter(Boolean).length;

  return (
    <div class="ll-dialog-backdrop ll-inv-backdrop">
      <div
        class="ll-inv"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ll-inv-title"
        data-ui-dialog
        ref={trap.ref}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onContextMenu={onUse}
        onDblClick={onUse}
      >
        <header>
          <h2 id="ll-inv-title">{I.title}</h2>
          <nav class="ll-tabs" aria-label={I.tabs}>
            <span class="active">{I.backpack}</span>
            {I.later.map((t) => (
              <span key={t} title={I.soon} aria-disabled="true">
                {t}
              </span>
            ))}
          </nav>
          <span class="ll-note">
            <kbd>Esc</kbd>
            {I.close}
          </span>
          <button type="button" class="ll-btn" onClick={onClose}>
            {I.done}
          </button>
        </header>
        <div class="ll-inv-cols">
          <section class="ll-inv-card" aria-label={I.equipped}>
            <h3>{I.equipped}</h3>
            <div class="ll-inv-gear" role="group" aria-label={I.equipped}>
              {view.equipment.map((g, i) => (
                <Slot
                  key={g.slot}
                  r={{ c: 'equipment', slot: i }}
                  s={g.item}
                  label={g.label}
                  focusable={focus.equipment === i}
                  selected={same(selected, { c: 'equipment', slot: i })}
                  held={same(held, { c: 'equipment', slot: i })}
                />
              ))}
            </div>
          </section>
          <section class="ll-inv-card" aria-label={I.backpack}>
            <h3>{`${I.backpack} · ${used(view.backpack)} / ${view.backpack.length} ${I.slots}`}</h3>
            {grid('backpack', view.backpack)}
            <p class="ll-note">{I.help}</p>
            {view.stash && (
              <>
                <h3>{`${I.stash} · ${used(view.stash)} / ${view.stash.length}${stashOpen ? '' : ` (${I.stashFar})`}`}</h3>
                {grid('stash', view.stash, !stashOpen)}
              </>
            )}
          </section>
          <section class="ll-inv-card" aria-label={I.details}>
            <h3>{I.details}</h3>
            {sel && selected ? <Details s={sel} r={selected} send={send} stash={stashOpen} /> : <p class="ll-note">{I.pick}</p>}
          </section>
        </div>
        {ghost && (
          <div class="ll-inv-ghost" style={{ left: `${ghost.x}px`, top: `${ghost.y}px` }} aria-hidden="true">
            <ItemIcon item={ghost.s.item} category={ghost.s.category} />
          </div>
        )}
      </div>
    </div>
  );
}
