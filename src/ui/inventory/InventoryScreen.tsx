import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useFocusTrap } from '../controls';
import { CraftingPanel } from '../crafting/CraftingPanel';
import { SkillsPanel } from '../progress/SkillsPanel';
import { RadioPanel } from '../radio/RadioPanel';
import { GaragePanel } from '../garage/GaragePanel';
import { lazyComponent } from '../lazy';
import { EN } from '../strings/en';
import { withFieldNotes } from '../journal/fieldNotes';
import type { HudStore } from '../store';
import { ActionPanel, Details } from './Details';
import { ItemIcon } from './ItemIcon';
import { refOf, same, Slot, type Ref } from './Slot';
import type { ContainerName, InventoryAction, InventoryView, SlotView } from './types';
import { useSlotDrag } from './useSlotDrag';
import './phone.css';

const I = EN.inventory;
const SURVIVORS_TAB = 'Survivors';
const TRADER_TAB = 'Trader';
const JOURNAL_TAB = 'Journal';
/** The Map tab (B32) loads with its drawing code the first time it's shown. */
const MapPanel = lazyComponent(() => import('../map/MapPanel').then((m) => m.MapPanel));
/** The Survivors tab (B40) loads the first time it's shown. */
/** The Trader tab (B41) loads the first time it's shown. */
const TraderPanel = lazyComponent(() => import('../trader/TraderPanel').then((m) => m.TraderPanel));
/** The Journal tab (B53) loads the first time it's shown. */
const JournalPanel = lazyComponent(() => import('../journal/JournalPanel').then((m) => m.JournalPanel));
const SurvivorsPanel = lazyComponent(() => import('../survivors/SurvivorsPanel').then((m) => m.SurvivorsPanel));
const used = (list: readonly (SlotView | null)[]) => list.filter(Boolean).length;

interface Shared {
  view: InventoryView;
  tab: Tab;
  setTab(t: Tab): void;
  /** The Crafting tab, when crafting exists (B18). */
  crafting: JSX.Element | null;
  /** The Skills tab, when there's progression (B20). */
  skills: JSX.Element | null;
  /** The Radio tab, when there's a radio (B25). */
  radio: JSX.Element | null;
  /** The Map tab (B32). */
  map: JSX.Element | null;
  /** The Garage tab, once vehicles are known about (B34). */
  garage: JSX.Element | null;
  /** The Survivors tab (B40). */
  survivors: JSX.Element | null;
  /** The Trader tab, while at Mack's cart (B41). */
  trader: JSX.Element | null;
  /** The Journal tab (B53). */
  journal: JSX.Element | null;
  send(a: InventoryAction): void;
  selected: Ref | null;
  held: Ref | null;
  focus: Record<ContainerName, number>;
  stashOpen: boolean;
  onClose(): void;
}

type Tab = 'backpack' | 'crafting' | 'map' | 'skills' | 'radio' | 'garage' | 'survivors' | 'trader' | 'journal';

/** The panel for a tab other than the backpack, if that tab exists. */
const panelOf = (p: Shared): JSX.Element | null => (p.tab === 'backpack' ? null : p[p.tab]);

/** Backpack, Crafting (B18), Map (B32), Skills (B20), Radio (B25), Garage (B34) … and Journal (B53) switch the screen. */
function Tabs({ p }: { p: Shared }): JSX.Element {
  const { tab, setTab } = p;
  const tabs: [Tab, string][] = [['backpack', I.backpack]];
  if (p.crafting) tabs.push(['crafting', I.crafting]);
  if (p.map) tabs.push(['map', I.map]);
  if (p.skills) tabs.push(['skills', I.skills]);
  if (p.radio) tabs.push(['radio', EN.radio.tab]);
  if (p.garage) tabs.push(['garage', EN.garage.tab]);
  if (p.survivors) tabs.push(['survivors', SURVIVORS_TAB]);
  if (p.trader) tabs.push(['trader', TRADER_TAB]);
  if (p.journal) tabs.push(['journal', JOURNAL_TAB]);
  return (
    <nav class="ll-tabs" role="tablist" aria-label={I.tabs}>
      {tabs.map(([t, label]) => (
        <button key={t} type="button" role="tab" class={tab === t ? 'active' : ''} aria-selected={tab === t} onClick={() => setTab(t)}>
          {label}
        </button>
      ))}
      {I.later.map((t) => (
        <span key={t} title={I.soon} aria-disabled="true">
          {t}
        </span>
      ))}
    </nav>
  );
}

function Grid({
  c,
  list,
  disabled = false,
  p,
}: {
  c: ContainerName;
  list: readonly (SlotView | null)[];
  disabled?: boolean;
  p: Shared;
}): JSX.Element {
  return (
    <div class="ll-inv-grid" role="group" aria-label={c === 'backpack' ? I.backpack : I.stash}>
      {list.map((s, i) => (
        <Slot
          key={i}
          r={{ c, slot: i }}
          s={s}
          focusable={!disabled && p.focus[c] === i}
          selected={same(p.selected, { c, slot: i })}
          held={same(p.held, { c, slot: i })}
          disabled={disabled}
        />
      ))}
    </div>
  );
}

function Gear({ p }: { p: Shared }): JSX.Element {
  return (
    <div class="ll-inv-gear" role="group" aria-label={I.equipped}>
      {p.view.equipment.map((g, i) => (
        <Slot
          key={g.slot}
          r={{ c: 'equipment', slot: i }}
          s={g.item}
          label={g.label}
          focusable={p.focus.equipment === i}
          selected={same(p.selected, { c: 'equipment', slot: i })}
          held={same(p.held, { c: 'equipment', slot: i })}
        />
      ))}
    </div>
  );
}

const stashTitle = (p: Shared, stash: readonly (SlotView | null)[]) =>
  `${p.view.stashName ?? I.stash} · ${used(stash)} / ${stash.length}${p.stashOpen ? '' : ` (${I.stashFar})`}`;

/** Desktop and tablet (B13, mockup 08): equipment, backpack + stash, details in three columns. */
function DesktopLayout({ p, sel }: { p: Shared; sel: SlotView | null }): JSX.Element {
  const { view } = p;
  return (
    <>
      <header>
        <h2 id="ll-inv-title">{I.title}</h2>
        <Tabs p={p} />
        <span class="ll-note">
          <kbd>Esc</kbd>
          {I.close}
        </span>
        <button type="button" class="ll-btn" onClick={p.onClose}>
          {I.done}
        </button>
      </header>
      {panelOf(p) ? (
        panelOf(p)
      ) : (
        <div class="ll-inv-cols">
          <section class="ll-inv-card" aria-label={I.equipped}>
            <h3>{I.equipped}</h3>
            <Gear p={p} />
          </section>
          <section class="ll-inv-card" aria-label={I.backpack}>
            <h3>{`${I.backpack} · ${used(view.backpack)} / ${view.backpack.length} ${I.slots}`}</h3>
            <Grid c="backpack" list={view.backpack} p={p} />
            <p class="ll-note">{I.help}</p>
            {view.stash && (
              <>
                <h3>{stashTitle(p, view.stash)}</h3>
                <Grid c="stash" list={view.stash} disabled={!p.stashOpen} p={p} />
              </>
            )}
          </section>
          <section class="ll-inv-card" aria-label={I.details}>
            <h3>{I.details}</h3>
            {sel && p.selected ? (
              <Details s={sel} r={p.selected} send={p.send} stash={p.stashOpen} view={view} />
            ) : (
              <p class="ll-note">{I.pick}</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

/** Phones (M2, mockup 38): a segmented switch between Equipped, Backpack and Stash, and the action panel beside it. */
function PhoneLayout({
  p,
  sel,
  seg,
  setSeg,
}: {
  p: Shared;
  sel: SlotView | null;
  seg: ContainerName;
  setSeg(c: ContainerName): void;
}): JSX.Element {
  const { view } = p;
  const segs: [ContainerName, string][] = [
    ['equipment', I.equippedShort],
    ['backpack', `${I.backpack} · ${used(view.backpack)}/${view.backpack.length}`],
  ];
  if (view.stash) segs.push(['stash', `${view.stashName ?? I.stashShort} · ${used(view.stash)}/${view.stash.length}`]);
  return (
    <>
      <header>
        <h2 id="ll-inv-title" class="ll-sr">
          {I.title}
        </h2>
        <Tabs p={p} />
        <button type="button" class="ll-close" aria-label={I.close2} onClick={p.onClose}>
          ×
        </button>
      </header>
      {panelOf(p) ? (
        panelOf(p)
      ) : (
        <div class="ll-inv-phone">
          <section class="ll-inv-card ll-inv-main" aria-label={I.backpack}>
            <div class="ll-seg" role="tablist" aria-label={I.segments}>
              {segs.map(([c, label]) => (
                <button key={c} type="button" role="tab" aria-selected={seg === c} onClick={() => setSeg(c)}>
                  {label}
                </button>
              ))}
            </div>
            <div class="ll-inv-scroll">
              {seg === 'equipment' && <Gear p={p} />}
              {seg === 'backpack' && <Grid c="backpack" list={view.backpack} p={p} />}
              {seg === 'stash' && view.stash && (
                <>
                  {!p.stashOpen && <p class="ll-note">{I.stashFar}</p>}
                  <Grid c="stash" list={view.stash} disabled={!p.stashOpen} p={p} />
                </>
              )}
              <p class="ll-note">{I.phoneHelp}</p>
            </div>
          </section>
          <section class="ll-inv-card ll-inv-side" aria-label={I.details}>
            {sel && p.selected ? (
              <ActionPanel s={sel} r={p.selected} send={p.send} stash={p.stashOpen} view={view} />
            ) : (
              <p class="ll-note">{I.pick}</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

/** The other tabs' panels, each only when its feature is on. */
function panels(
  hud: HudStore,
  phone: boolean,
): Pick<Shared, 'crafting' | 'skills' | 'radio' | 'map' | 'garage' | 'survivors' | 'trader' | 'journal'> {
  const craft = hud.craft.value,
    skills = hud.skills.value,
    radio = hud.radio.value,
    garage = hud.garage.value,
    survivors = hud.survivors.value,
    trader = hud.trader.value,
    journal = withFieldNotes(hud.journal.value, hud.fieldNotes.value);
  return {
    crafting: craft ? <CraftingPanel v={craft} a={hud.actions.craft} phone={phone} /> : null,
    skills: skills ? <SkillsPanel v={skills} take={hud.actions.progress.perk} phone={phone} /> : null,
    radio: radio ? <RadioPanel v={radio} phone={phone} /> : null,
    garage: garage ? <GaragePanel v={garage} a={hud.actions.garage} phone={phone} /> : null,
    map: hud.hasMap.value ? <MapPanel.Lazy hud={hud} phone={phone} /> : null,
    survivors: survivors ? <SurvivorsPanel.Lazy v={survivors} phone={phone} /> : null,
    trader: trader ? <TraderPanel.Lazy v={trader} a={hud.actions.trader} phone={phone} /> : null,
    journal: journal ? <JournalPanel.Lazy v={journal} a={hud.actions.journal} phone={phone} /> : null,
  };
}

/**
 * The inventory (B13, mockup 08; phone layout M2, mockup 38): equipment, the backpack grid and the
 * home stash, with what the selected item can do; the Crafting tab (B18). The game keeps running behind it.
 * - Mouse: drag to move (onto a different item to swap), Shift+click to send across, right-click or
 *   double-click to wear/wield.
 * - Touch: tap to select, tap an empty slot to move the selected item there, hold 300 ms to drag.
 * - Keyboard: arrows move, Enter picks up and puts down, Shift+Enter sends across, U wears/wields, 1–5 binds.
 */
export function InventoryScreen({ hud, onClose, phone = false }: { hud: HudStore; onClose(): void; phone?: boolean }): JSX.Element | null {
  const view = hud.inventory.value;
  const send = (a: InventoryAction) => hud.actions.inventory(a);
  const trap = useFocusTrap<HTMLDivElement>();
  const [selected, setSelected] = useState<Ref | null>({ c: 'backpack', slot: 0 });
  const [held, setHeld] = useState<Ref | null>(null);
  const [focus, setFocus] = useState<Record<ContainerName, number>>({ backpack: 0, stash: 0, equipment: 0 });
  const [seg, setSeg] = useState<ContainerName>('backpack');
  // The open tab lives in the store, so M can open the menu on the Map tab (B32).
  const tab = hud.menuTab.value as Tab;
  const setTab = (t: Tab) => (hud.menuTab.value = t);
  const slotAt = (r: Ref): SlotView | null =>
    (r.c === 'backpack' ? view?.backpack[r.slot] : r.c === 'stash' ? view?.stash?.[r.slot] : view?.equipment[r.slot]?.item) ?? null;
  const moveTo = (from: Ref, to: Ref) => {
    if (!same(from, to)) send({ kind: 'move', from: from.c, fromSlot: from.slot, to: to.c, toSlot: to.slot });
  };
  const drag = useSlotDrag(slotAt, (from, to) => {
    moveTo(from, to);
    setSelected(to);
  });
  // Start on the first backpack slot rather than the header buttons.
  useEffect(() => trap.ref.current?.querySelector<HTMLElement>('[data-c="backpack"][data-slot="0"]')?.focus(), []);

  if (!view) return null;
  const stashOpen = !!view.stash && view.stashReachable;

  const onPointerDown = (e: PointerEvent) => {
    const r = refOf(e.target);
    if (!r || e.button !== 0) return;
    if (e.shiftKey) return send({ kind: 'quick', from: r.c, slot: r.slot });
    if (!phone) setSelected(r);
    if (slotAt(r)) drag.start(e, r);
  };
  // Phones select on tap; a tap on an empty slot moves the selected item there.
  const onClick = (e: MouseEvent) => {
    const r = refOf(e.target);
    if (!phone || !r) return;
    if (selected && slotAt(selected) && !slotAt(r) && !same(selected, r)) moveTo(selected, r);
    setSelected(r);
  };
  // Right-click or double-click wears/wields. Not on phones: a long press (which some browsers report
  // as a right-click) starts a drag there, and the action panel has the buttons.
  const onUse = (e: Event) => {
    const r = refOf(e.target);
    if (!r || !slotAt(r)) return;
    e.preventDefault();
    if (phone) return;
    send({ kind: 'use', from: r.c, slot: r.slot });
  };

  const grids: Record<ContainerName, { size: number; cols: number }> = {
    backpack: { size: view.backpack.length, cols: phone ? 6 : 4 },
    stash: { size: view.stash?.length ?? 0, cols: phone ? 6 : 4 },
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

  const shared: Shared = { view, send, selected, held, focus, stashOpen, onClose, tab, setTab, ...panels(hud, phone) };
  const sel = selected && slotAt(selected);
  const ghost = drag.ghost;
  return (
    <div class="ll-dialog-backdrop ll-inv-backdrop" data-ui-control>
      <div
        class={`ll-inv${phone ? ' phone' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ll-inv-title"
        data-ui-dialog
        ref={trap.ref}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onContextMenu={onUse}
        onDblClick={onUse}
      >
        {phone ? <PhoneLayout p={shared} sel={sel} seg={seg} setSeg={setSeg} /> : <DesktopLayout p={shared} sel={sel} />}
        {ghost && (
          <div class="ll-inv-ghost" style={{ left: `${ghost.x}px`, top: `${ghost.y}px` }} aria-hidden="true">
            <ItemIcon item={ghost.s.item} category={ghost.s.category} />
          </div>
        )}
      </div>
    </div>
  );
}
