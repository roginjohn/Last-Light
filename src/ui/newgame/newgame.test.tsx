// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHudStore } from '../store';
import { Ending } from './Ending';
import { NewGameSetup } from './NewGameSetup';
import type { RunChoice } from './types';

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
const click = (el: Element | null) => act(() => void (el as HTMLElement).click());

describe('new game setup (B39)', () => {
  it('Campaign by default; Custom shows its sliders and starts with what they say', () => {
    const start = vi.fn<(r: RunChoice) => void>();
    const root = mount(<NewGameSetup start={start} cancel={() => {}} />);
    expect(root.querySelectorAll('input[type=range]')).toHaveLength(0);
    click(root.querySelector('[data-start]'));
    expect(start).toHaveBeenLastCalledWith({
      mode: 'campaign',
      day: 1,
      horde: 1,
      loot: 1,
      permadeath: false,
      masts: 5,
      difficulty: 'normal',
    });
    click(root.querySelector('[data-mode="custom"]'));
    const sliders = root.querySelectorAll<HTMLInputElement>('input[type=range]');
    expect(sliders).toHaveLength(4);
    act(() => {
      sliders[1]!.value = '2';
      sliders[1]!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    click(root.querySelector('input[type=checkbox]'));
    click(root.querySelector('[data-start]'));
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'custom', horde: 2, permadeath: true }));
    click(root.querySelector('[data-mode="endless"]'));
    click(root.querySelector('[data-start]'));
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'endless' }));
  });

  it('Campaign and Endless pick a difficulty (B57): it sets the horde and the loot; Custom has none', () => {
    const start = vi.fn<(r: RunChoice) => void>();
    const root = mount(<NewGameSetup start={start} cancel={() => {}} />);
    expect(root.querySelector('[data-difficulty="normal"]')?.getAttribute('aria-checked')).toBe('true');
    click(root.querySelector('[data-difficulty="hard"]'));
    click(root.querySelector('[data-start]'));
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'campaign', difficulty: 'hard', horde: 1.1, loot: 0.95 }));
    click(root.querySelector('[data-mode="custom"]'));
    expect(root.querySelector('[data-difficulty]')).toBeNull();
    click(root.querySelector('[data-start]'));
    expect(start.mock.lastCall?.[0].difficulty).toBeUndefined();
  });
});

describe('the ending (B39)', () => {
  it('rescued: keep playing or a new game; lost: only a new game', () => {
    const hud = createHudStore();
    const newGame = vi.fn();
    hud.actions.saves = { ...hud.actions.saves, newGame };
    const close = vi.fn();
    hud.ending.value = { won: true, nights: 14, masts: 5, endless: false };
    let root = mount(<Ending hud={hud} onClose={close} />);
    expect(root.textContent).toContain('Rescued');
    expect(root.textContent).toContain('14 nights');
    click([...root.querySelectorAll('button')].find((b) => b.textContent === 'Keep playing')!);
    expect(close).toHaveBeenCalled();
    click(root.querySelector('[data-newgame]'));
    expect(newGame).toHaveBeenCalled();
    act(() => render(null, host));
    hud.ending.value = { won: false, nights: 3, masts: 1, endless: false };
    root = mount(<Ending hud={hud} onClose={close} />);
    expect(root.textContent).toContain('Permadeath');
    expect([...root.querySelectorAll('button')].some((b) => b.textContent === 'Keep playing')).toBe(false);
  });
});
