// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PAD_PRESS } from './bindings';
import { createPadReader } from './gamepad';
import { InputState } from './input';

const pad = { buttons: new Array<number>(17).fill(0), axes: [0, 0, 0, 0] };
const fake = () =>
  [
    {
      id: 'Test pad',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [...pad.axes],
      buttons: pad.buttons.map((v) => ({ pressed: v > 0.5, touched: v > 0, value: v })),
    },
  ] as unknown as Gamepad[];

beforeEach(() => {
  pad.buttons.fill(0);
  pad.axes = [0, 0, 0, 0];
  Object.defineProperty(navigator, 'getGamepads', { value: fake, configurable: true });
  document.body.innerHTML = '<div id="ui"></div>';
});
afterEach(() => (document.body.innerHTML = ''));

describe('gamepad (B56)', () => {
  it('buttons go through the bindings as pad codes; the pad becomes the input mode', () => {
    const s = new InputState();
    const r = createPadReader(s);
    pad.buttons[1] = 1; // B: dodge
    r.poll(0, false);
    expect(s.wasPressed('dodge')).toBe(true);
    expect(s.mode).toBe('gamepad');
    pad.buttons[1] = 0;
    r.poll(16, false);
    expect(s.isHeld('dodge')).toBe(false);
  });

  it('the left stick moves (with a dead zone); the right stick turns the camera', () => {
    const s = new InputState();
    const r = createPadReader(s);
    pad.axes = [0.1, -0.1, 0, 0];
    r.poll(0, false);
    expect(s.analog).toBeNull();
    pad.axes = [0, -1, 1, 0];
    r.poll(16, false);
    r.poll(32, false);
    expect(s.analog).toEqual({ x: 0, y: 1 });
    expect(s.turning).toBe(true);
    pad.axes = [0, 0, 0, 0];
    r.poll(48, false);
    expect(s.analog).toBeNull();
    expect(s.turning).toBe(false);
  });

  it('in a menu the d-pad moves focus, A clicks, B goes back, RB switches tabs; play buttons stay out', () => {
    (document.getElementById('ui') as HTMLElement).innerHTML = `<div role="dialog">
      <div role="tablist"><button role="tab" aria-selected="true">One</button><button role="tab" aria-selected="false">Two</button></div>
      <button id="a">a</button><button id="b">b</button></div>`;
    for (const el of document.querySelectorAll('button')) el.getClientRects = () => [{}] as unknown as DOMRectList;
    let clicked = '';
    document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => (clicked = b.id || b.textContent || '')));
    const s = new InputState();
    const r = createPadReader(s);
    let t = 0;
    const press = (i: number) => {
      pad.buttons[i] = 1;
      r.poll((t += 16), true);
      pad.buttons[i] = 0;
      r.poll((t += 16), true);
    };
    r.poll(t, true);
    press(13); // down: the first control
    press(13);
    press(13);
    expect(document.activeElement?.id).toBe('a');
    press(0);
    expect(clicked).toBe('a');
    press(5);
    expect(clicked).toBe('Two');
    press(1);
    expect(s.wasPressed('pause')).toBe(true);
    expect(s.wasPressed('interact')).toBe(false);
  });

  it('while the Controls page waits, a press goes to it and not the game', () => {
    (document.getElementById('ui') as HTMLElement).innerHTML = '<section data-capturing="pad"></section>';
    const got: string[] = [];
    window.addEventListener(PAD_PRESS, (e) => got.push((e as CustomEvent<string>).detail));
    const s = new InputState();
    const r = createPadReader(s);
    pad.buttons[3] = 1;
    r.poll(0, true);
    expect(got).toEqual(['Pad3']);
    expect(s.wasPressed('build')).toBe(false);
  });
});
