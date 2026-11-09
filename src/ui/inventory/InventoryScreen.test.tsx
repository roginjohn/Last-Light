// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { describe, expect, it } from 'vitest';
import { createHudStore } from '../store';
import { InventoryScreen } from './InventoryScreen';
import type { InventoryAction, InventoryView, SlotView } from './types';

const item = (id: string, count = 1, category = 'material'): SlotView => ({
  item: id,
  name: id,
  category,
  description: '',
  count,
  stack: 50,
  wear: -1,
  use: category === 'food' ? ('eat' as const) : null,
  stats: [],
});
const view: InventoryView = {
  backpack: [item('cloth', 3), null, item('bat', 1, 'weapon'), item('beans', 2, 'food')],
  stash: [null, null],
  stashReachable: true,
  equipment: [
    { slot: 'head', label: 'Head', item: null },
    { slot: 'primary', label: 'Primary', item: item('crowbar', 1, 'weapon') },
  ],
  quickbar: [],
};

function mount(phone = false) {
  const hud = createHudStore();
  const sent: InventoryAction[] = [];
  hud.inventory.value = view;
  hud.actions.inventory = (a) => sent.push(a);
  const host = document.createElement('div');
  document.body.appendChild(host);
  act(() => render(<InventoryScreen hud={hud} onClose={() => {}} phone={phone} />, host));
  const slot = (c: string, i: number) => host.querySelector<HTMLElement>(`[data-c="${c}"][data-slot="${i}"]`)!;
  const key = (el: Element, k: string, shift = false) =>
    act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true })));
  return { host, sent, slot, key };
}

describe('inventory screen (B13)', () => {
  it('opens on the first backpack slot; one tab stop per grid', () => {
    const { slot } = mount();
    expect(document.activeElement).toBe(slot('backpack', 0));
    expect(slot('backpack', 0).tabIndex).toBe(0);
    expect(slot('backpack', 1).tabIndex).toBe(-1);
    expect(slot('equipment', 0).tabIndex).toBe(0);
  });

  it('keyboard: Enter picks up and puts down, Shift+Enter sends across, U uses, 1–5 binds', () => {
    const { sent, slot, key } = mount();
    key(slot('backpack', 0), 'Enter');
    key(slot('backpack', 0), 'ArrowRight');
    expect(document.activeElement).toBe(slot('backpack', 1));
    key(slot('backpack', 1), 'Enter');
    key(slot('backpack', 2), 'Enter', true);
    key(slot('backpack', 2), 'u');
    key(slot('backpack', 2), '3');
    key(slot('backpack', 1), '3'); // empty slot: nothing to bind
    expect(sent).toEqual([
      { kind: 'move', from: 'backpack', fromSlot: 0, to: 'backpack', toSlot: 1 },
      { kind: 'quick', from: 'backpack', slot: 2 },
      { kind: 'use', from: 'backpack', slot: 2 },
      { kind: 'bind', key: 3, item: 'bat' },
    ]);
  });

  it('mouse: Shift-click sends across, right-click uses, and the details panel shows the picked item', () => {
    const { host, sent, slot } = mount();
    act(() => void slot('backpack', 2).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })));
    expect(host.querySelector('.ll-inv-details h3')?.textContent).toBe('bat');
    act(() => void slot('backpack', 0).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, shiftKey: true })));
    act(() => void slot('equipment', 1).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(sent).toEqual([
      { kind: 'quick', from: 'backpack', slot: 0 },
      { kind: 'use', from: 'equipment', slot: 1 },
    ]);
  });

  it('a stash away from home is shown but can’t be used', () => {
    const hud = createHudStore();
    hud.inventory.value = { ...view, stashReachable: false };
    const host = document.createElement('div');
    act(() => render(<InventoryScreen hud={hud} onClose={() => {}} />, host));
    expect(host.textContent).toContain('only reachable at home');
    expect([...host.querySelectorAll<HTMLButtonElement>('[data-c="stash"]')].every((b) => b.disabled)).toBe(true);
  });
});

describe('inventory screen on a phone (M2)', () => {
  const tap = (el: HTMLElement) =>
    act(() => {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'touch' }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'touch' }));
      el.click();
    });
  const button = (host: HTMLElement, text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;

  it('segments switch between Equipped, Backpack and Stash', () => {
    const { host, slot } = mount(true);
    const tabs = [...host.querySelectorAll<HTMLElement>('.ll-seg [role=tab]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Equipped', 'Backpack · 3/4', 'Stash · 0/2']);
    expect(slot('backpack', 0)).not.toBeNull();
    expect(host.querySelector('[data-c="equipment"]')).toBeNull();
    act(() => tabs[0]!.click());
    expect(host.querySelector('[data-c="equipment"]')).not.toBeNull();
    expect(host.querySelector('[data-c="backpack"]')).toBeNull();
  });

  it('tap selects, tap an empty slot moves there; the action panel acts on the selection', () => {
    const { host, sent, slot } = mount(true);
    tap(slot('backpack', 2));
    expect(host.querySelector('.ll-inv-act h3')?.textContent).toBe('bat');
    tap(slot('backpack', 1)); // empty: the bat moves here
    tap(slot('backpack', 0)); // cloth ×3
    act(() => button(host, 'Split ½').click());
    act(() => button(host, 'To stash').click());
    act(() => (host.querySelector('[aria-label="Quickbar key 4"]') as HTMLElement).click());
    expect(sent).toEqual([
      { kind: 'move', from: 'backpack', fromSlot: 2, to: 'backpack', toSlot: 1 },
      { kind: 'move', from: 'backpack', fromSlot: 0, to: 'backpack', toSlot: 1, count: 1 },
      { kind: 'quick', from: 'backpack', slot: 0 },
      { kind: 'bind', key: 4, item: 'cloth' },
    ]);
  });

  it('food has an Eat button that uses it (B16)', () => {
    const { host, sent, slot } = mount(true);
    tap(slot('backpack', 3));
    act(() => button(host, 'Eat').click());
    expect(sent).toEqual([{ kind: 'use', from: 'backpack', slot: 3 }]);
  });

  it('a long press is not a right-click on a phone', () => {
    const { sent, slot } = mount(true);
    act(() => void slot('backpack', 2).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    expect(sent).toEqual([]);
  });
});
