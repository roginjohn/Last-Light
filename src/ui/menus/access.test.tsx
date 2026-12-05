// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../core/settings';
import { PAD_PRESS } from '../../platform/bindings';
import { Captions } from '../hud/Captions';
import { createHudStore, createSettingsStore } from '../store';
import { AccessSettings } from './AccessSettings';
import { ControlsSettings } from './ControlsSettings';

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
const store = () => createSettingsStore({ ...DEFAULT_SETTINGS }, () => {});
const radio = (root: Element, group: string, label: string) =>
  [...root.querySelectorAll<HTMLElement>(`[role=radiogroup][aria-label="${group}"] [role=radio]`)].find(
    (r) => r.textContent?.trim() === label,
  )!;
const click = (el: Element) => act(() => void (el as HTMLElement).click());

describe('Accessibility page (B56)', () => {
  it('sets text size, motion, flashing, colour-blind cues and subtitles at once', () => {
    const s = store();
    const root = mount(<AccessSettings store={s} />);
    click(radio(root, 'Text size', '130%'));
    expect(s.settings.value.textScale).toBe(1.3);
    click(radio(root, 'Reduce motion', 'On'));
    expect(s.settings.value.reduceMotion).toBe('on');
    click(root.querySelector('[role=switch][aria-label="Reduce flashing"]')!);
    expect(s.settings.value.reduceFlashing).toBe(true);
    click(radio(root, 'Colour-blind cues', 'Red-green'));
    expect(s.settings.value.colorVision).toBe('redgreen');
    click(root.querySelector('[role=switch][aria-label="Subtitles for sounds"]')!);
    expect(s.settings.value.subtitles).toBe(true);
    expect(root.querySelector('input[type=range]')).not.toBeNull(); // screen shake moved here
  });
});

describe('Controls page (B56)', () => {
  const cell = (root: Element, name: RegExp) =>
    [...root.querySelectorAll<HTMLButtonElement>('button.ll-bind')].find((b) => name.test(b.getAttribute('aria-label') ?? ''))!;

  it('rebinds a key: waits, takes the next key, says what moved; Esc cancels', () => {
    const s = store();
    const root = mount(<ControlsSettings store={s} />);
    click(cell(root, /^Dodge, Keyboard/));
    expect(root.querySelector('[data-capturing="keys"]')).not.toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', bubbles: true })));
    expect(s.settings.value.keyBindings.dodge).toContain('KeyE');
    expect(s.settings.value.keyBindings.interact).not.toContain('KeyE');
    expect(root.querySelector('[role=status]')?.textContent).toMatch(/Dodge: E \(taken from Interact/);
    click(cell(root, /^Sprint, Keyboard/));
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true })));
    expect(root.querySelector('[data-capturing]')).toBeNull();
    expect(s.settings.value.keyBindings.sprint).toBeUndefined();
  });

  it('rebinds a pad button from the pad, and resets everything', () => {
    const s = store();
    const root = mount(<ControlsSettings store={s} />);
    click(cell(root, /^Dodge, Gamepad: B/));
    expect(root.querySelector('[data-capturing="pad"]')).not.toBeNull();
    act(() => void window.dispatchEvent(new CustomEvent(PAD_PRESS, { detail: 'Pad3' })));
    expect(cell(root, /^Dodge, Gamepad/).getAttribute('aria-label')).toMatch(/Gamepad: Y/);
    click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Reset to defaults')!);
    expect(s.settings.value.keyBindings).toEqual({});
  });

  it('the pause button is fixed', () => {
    const root = mount(<ControlsSettings store={store()} />);
    const pause = [...root.querySelectorAll<HTMLButtonElement>('button.ll-bind')].filter((b) =>
      /^Pause/.test(b.getAttribute('aria-label') ?? ''),
    );
    expect(pause.length).toBeGreaterThan(0);
    expect(pause.every((b) => b.disabled)).toBe(true);
  });
});

describe('captions line (B56)', () => {
  it('shows each caption with an arrow and a spoken side', () => {
    const hud = createHudStore();
    hud.captions.value = [
      { id: 1, text: 'Bell rings', side: 0, until: 3 },
      { id: 2, text: 'Zombie groaning', side: -1, until: 3 },
    ];
    const root = mount(<Captions hud={hud} />);
    const lines = [...root.querySelectorAll('.ll-captions > div')];
    expect(lines.map((l) => l.textContent)).toEqual(['Bell rings', '◀Zombie groaning, on your left']);
    expect(root.querySelector('.ll-captions')?.getAttribute('role')).toBe('log');
  });
});
