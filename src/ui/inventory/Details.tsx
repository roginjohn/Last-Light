import type { JSX } from 'preact';
import { EN } from '../strings/en';
import { ItemIcon } from './ItemIcon';
import type { Ref } from './Slot';
import type { InventoryAction, InventoryView, SlotView } from './types';
import { textOf } from '../../content/text';

const I = EN.inventory;

interface ActionProps {
  s: SlotView;
  r: Ref;
  send: (a: InventoryAction) => void;
  /** The stash can be used now (at home). */
  stash: boolean;
  view: InventoryView;
}

/** The first empty slot of the container `r` is in, other than `r` itself (for Split), or −1. */
function emptySlot(view: InventoryView, r: Ref): number {
  const list = r.c === 'backpack' ? view.backpack : r.c === 'stash' ? view.stash : null;
  return list ? list.findIndex((x, i) => !x && i !== r.slot) : -1;
}

/** The buttons for what an item can do: wear/wield or take off, send across, split a stack in half. */
function Actions({ s, r, send, stash, view }: ActionProps): JSX.Element {
  const wearable = s.category === 'weapon' || s.category === 'clothing' || s.category === 'tool';
  const other = r.c === 'backpack' ? (stash ? I.toStash : null) : r.c === 'stash' ? I.toBackpack : null;
  const free = s.count > 1 ? emptySlot(view, r) : -1;
  return (
    <div class="ll-pin ll-inv-actions">
      {s.use && r.c !== 'equipment' && (
        <button type="button" class="ll-btn primary" onClick={() => send({ kind: 'use', from: r.c, slot: r.slot })}>
          {EN.needs[s.use]}
        </button>
      )}
      {wearable && (
        <button type="button" class="ll-btn primary" onClick={() => send({ kind: 'use', from: r.c, slot: r.slot })}>
          {r.c === 'equipment' ? I.takeOff : s.category === 'weapon' ? I.wield : I.wear}
        </button>
      )}
      {other && (
        <button type="button" class="ll-btn" onClick={() => send({ kind: 'quick', from: r.c, slot: r.slot })}>
          {other}
        </button>
      )}
      {free >= 0 && (
        <button
          type="button"
          class="ll-btn"
          onClick={() => send({ kind: 'move', from: r.c, fromSlot: r.slot, to: r.c, toSlot: free, count: Math.floor(s.count / 2) })}
        >
          {I.split}
        </button>
      )}
    </div>
  );
}

function BindKeys({ s, send }: { s: SlotView; send: (a: InventoryAction) => void }): JSX.Element {
  return (
    <div class="ll-pin ll-inv-bind" role="group" aria-label={I.bind}>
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
  );
}

/** Desktop details (B13, mockup 08): description, stats, actions, quickbar keys. */
export function Details(p: ActionProps): JSX.Element {
  const { s } = p;
  return (
    <div class="ll-inv-details" aria-live="polite">
      <h3>{s.name}</h3>
      <span class="ll-tag">{s.category}</span>
      <p class="ll-note">{textOf('items', s.item)}</p>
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
      <Actions {...p} />
      <BindKeys s={s} send={p.send} />
    </div>
  );
}

/** Phone action panel (M2, mockup 38): the selected item's name and one line of stats, big action buttons, quickbar keys. */
export function ActionPanel(p: ActionProps): JSX.Element {
  const { s } = p;
  const line = [s.category, ...s.stats.slice(0, 2).map((x) => `${x.label} ${x.value}`)].join(' · ');
  return (
    <div class="ll-inv-act" aria-live="polite">
      <div class="ll-inv-act-head">
        <ItemIcon item={s.item} category={s.category} size={36} />
        <div>
          <h3>{s.name}</h3>
          <span class="ll-note">{line}</span>
        </div>
      </div>
      <Actions {...p} />
      <BindKeys s={s} send={p.send} />
    </div>
  );
}
