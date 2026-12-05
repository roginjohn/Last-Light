import type { JSX } from 'preact';
import { EN } from '../strings/en';
import { ItemIcon } from './ItemIcon';
import type { ContainerName, SlotView } from './types';

const I = EN.inventory;

/** A slot address: which container and which slot in it. */
export type Ref = { c: ContainerName; slot: number };
export const same = (a: Ref | null, b: Ref): boolean => !!a && a.c === b.c && a.slot === b.slot;
const slotLabel = (n: number, s: SlotView | null) => `${n + 1}: ${s ? `${s.name}${s.count > 1 ? ` ×${s.count}` : ''}` : I.empty}`;

/** The slot under a pointer or key event (null if none, or if it's disabled). */
export function refOf(el: EventTarget | null): Ref | null {
  const b = el instanceof Element ? el.closest<HTMLElement>('[data-c]') : null;
  if (!b || b.hasAttribute('disabled')) return null;
  return { c: b.dataset.c as ContainerName, slot: Number(b.dataset.slot) };
}

export interface SlotProps {
  r: Ref;
  s: SlotView | null;
  focusable: boolean;
  selected: boolean;
  held: boolean;
  disabled?: boolean;
  label?: string;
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
          <small>
            {label}
            <span class="ll-sr">: </span>
          </small>
          {s ? s.name : <span aria-hidden="true">—</span>}
          {!s && <span class="ll-sr">{I.empty}</span>}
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

export function Slot(p: SlotProps): JSX.Element {
  return (
    <button
      type="button"
      class={slotClass(p)}
      data-c={p.r.c}
      data-slot={p.r.slot}
      tabIndex={p.focusable ? 0 : -1}
      disabled={p.disabled}
      aria-label={p.label ? undefined : slotLabel(p.r.slot, p.s)} /* gear: named by what it shows (B56, axe) */
      aria-pressed={p.selected}
    >
      <SlotFace s={p.s} label={p.label} />
    </button>
  );
}
