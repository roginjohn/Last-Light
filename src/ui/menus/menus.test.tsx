// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/settings';
import { createSettingsStore } from '../store';
import { ContentWarning } from './ContentWarning';
import { QuickSettings } from './QuickSettings';

let host: HTMLElement;
function mount(node: preact.ComponentChild): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  act(() => render(node, host));
  return host;
}
afterEach(() => {
  act(() => render(null, host));
  host.remove();
});

const key = (el: Element, k: string, shift = false) =>
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true })));
const radios = (root: Element, label: string) =>
  [...root.querySelectorAll(`[role=radiogroup][aria-label="${label}"] [role=radio]`)] as HTMLElement[];
const settingsStore = () => createSettingsStore({ ...DEFAULT_SETTINGS, contentWarningSeen: true }, () => {});
const open = (store = settingsStore(), onClose = () => {}) =>
  mount(<QuickSettings store={store} paused activeGraphics="medium" onClose={onClose} onReload={() => {}} />);

describe('quick settings', () => {
  it('opens with focus on the first control and says the game is paused', () => {
    const root = open();
    expect(document.activeElement?.getAttribute('data-value')).toBe('dark');
    expect(root.textContent).toContain('game paused');
  });

  it('radio groups: one tab stop, arrow keys move and select', () => {
    const store = settingsStore();
    const root = open(store);
    const gore = radios(root, 'Blood & gore');
    expect(gore.map((r) => r.tabIndex)).toEqual([-1, -1, 0]); // only the checked one is in the tab order
    key(gore[2]!, 'ArrowLeft');
    expect(store.settings.value.gore).toBe('low');
    key(radios(root, 'Blood & gore')[1]!, 'Home');
    expect(store.settings.value.gore).toBe('off');
    key(radios(root, 'Camera')[0]!, 'ArrowRight');
    expect(store.settings.value.cameraMode).toBe('orthographic');
  });

  it('Tab wraps inside the panel (focus trap), both ways', () => {
    const root = open();
    const dialog = root.querySelector('[role=dialog]')!;
    const focusables = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), input:not([disabled])')];
    focusables.at(-1)!.focus();
    key(dialog, 'Tab');
    expect(document.activeElement).toBe(focusables[0]);
    key(dialog, 'Tab', true);
    expect(document.activeElement).toBe(focusables.at(-1));
  });

  it('switches and sliders change settings; Resume closes', () => {
    const store = settingsStore();
    const onClose = vi.fn();
    const root = open(store, onClose);
    act(() => (root.querySelector('[role=switch][aria-label="Pause menus at night"]') as HTMLElement).click());
    expect(store.settings.value.nightPause).toBe(false);
    const fov = [...root.querySelectorAll('label.ll-row')].find((l) => l.textContent?.includes('Field of view'))!.querySelector('input')!;
    act(() => {
      fov.value = '30';
      fov.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(store.settings.value.fov).toBe(30);
    act(() => [...root.querySelectorAll('button')].find((b) => b.textContent === 'Resume')!.click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('parental lock: locking disables the blood choice until the PIN is entered', () => {
    const store = settingsStore();
    const root = open(store);
    const click = (text: string) => act(() => [...root.querySelectorAll('button')].find((b) => b.textContent === text)!.click());
    const typePin = (pin: string) =>
      act(() => {
        const input = root.querySelector<HTMLInputElement>('input[type=password]')!;
        input.value = pin;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    click('Lock with a PIN…');
    typePin('12');
    click('Lock');
    expect(root.querySelector('[role=alert]')?.textContent).toBe('Enter 4 digits.');
    typePin('2468');
    click('Lock');
    expect(store.locked).toBe(true);
    expect(radios(root, 'Blood & gore').every((r) => (r as HTMLButtonElement).disabled)).toBe(true);
    click('Unlock…');
    typePin('1111');
    click('Unlock');
    expect(root.querySelector('[role=alert]')?.textContent).toBe('That PIN doesn’t match.');
    typePin('2468');
    click('Unlock');
    expect(store.locked).toBe(false);
  });
});

describe('content warning', () => {
  it('asks for a blood level, can lock it, and marks itself seen', () => {
    const store = createSettingsStore({ ...DEFAULT_SETTINGS }, () => {});
    const onDone = vi.fn();
    const root = mount(<ContentWarning store={store} onDone={onDone} />);
    expect(root.querySelector('[role=alertdialog]')).not.toBeNull();
    key(radios(root, 'Blood & gore')[2]!, 'ArrowLeft'); // Full → Low
    act(() => {
      const box = root.querySelector<HTMLInputElement>('input[type=checkbox]')!;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    });
    act(() => {
      const pin = root.querySelector<HTMLInputElement>('input[type=password]')!;
      pin.value = '1357';
      pin.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => root.querySelector<HTMLButtonElement>('button[type=submit]')!.click());
    expect(onDone).toHaveBeenCalledOnce();
    expect(store.settings.value).toMatchObject({ gore: 'low', contentWarningSeen: true });
    expect(store.locked).toBe(true);
  });
});
