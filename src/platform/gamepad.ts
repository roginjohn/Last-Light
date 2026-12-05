import { PAD_PRESS } from './bindings';
import type { InputState } from './input';

/**
 * Gamepad (B56, ADR 0061), loaded the first time a pad connects. Polled every animation frame
 * (before the frame pacer, so a quick tap is never missed behind a 10 fps menu):
 * - **Play:** buttons go through the bindings as `Pad<n>` codes (standard mapping), so they rebind
 *   like keys. The left stick moves (analogue, like the touch stick), the right stick turns the
 *   camera (snapping when let go, as a right-drag does) and zooms when pushed up or down.
 * - **Menus:** the d-pad or left stick moves focus through the open dialog's controls (up/down) and
 *   steps a choice or slider (left/right); A chooses, B goes back, LB/RB switch tabs or pages. View
 *   and Menu still reach the game (inventory, pause), so they close what they opened.
 * - **Build mode:** the d-pad picks the piece (left/right) and the tab (up/down); the rest is in
 *   `app/controls` (the ghost on the left stick).
 * - **Rebinding:** while the Controls page waits for a button, the press goes to it (`PAD_PRESS`).
 */

const DEAD = 0.22;
const TURN_SPEED = 2.6; // radians a second at full tilt
const REPEAT_FIRST = 350;
const REPEAT_NEXT = 110;
const ZOOM_EVERY = 160;
const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), [tabindex="0"]';
const B = { a: 0, b: 1, lb: 4, rb: 5, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 } as const;

type Dir = 'up' | 'down' | 'left' | 'right';

export interface PadReader {
  /** One poll. `now` in ms; `menu`: a menu is open (the pad drives it). */
  poll(now: number, menu: boolean): void;
}

const pressed = (b: GamepadButton | undefined): boolean => !!b && (b.pressed || b.value > 0.4);
const dead = (v: number): number => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

/** The pad in use: the first with the standard mapping, else the first at all. */
function activePad(): Gamepad | null {
  const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected);
  return pads.find((p) => p.mapping === 'standard') ?? pads[0] ?? null;
}

/** The open dialog on top (menus), or null. */
function topDialog(): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>('#ui [role="dialog"], #ui [role="alertdialog"]');
  return all[all.length - 1] ?? null;
}

function visible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

/** Moves focus to the previous or next control in the dialog. */
function moveFocus(root: HTMLElement, step: number): void {
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
  if (!items.length) return;
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = at < 0 ? items[0] : items[Math.min(items.length - 1, Math.max(0, at + step))];
  next?.focus();
  next?.scrollIntoView?.({ block: 'nearest' });
}

/** Left/right on the focused control: a slider steps; a choice or anything else gets the arrow key. */
function stepControl(root: HTMLElement, dir: -1 | 1): void {
  const el = document.activeElement as HTMLElement | null;
  if (!el || !root.contains(el)) return moveFocus(root, 0);
  if (el instanceof HTMLInputElement && el.type === 'range') {
    const step = Number(el.step) || 1;
    const v = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + dir * step));
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const key = dir < 0 ? 'ArrowLeft' : 'ArrowRight';
  el.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
}

/** LB/RB: the dialog's pages (the pause rail) or its first row of tabs. */
function switchTab(root: HTMLElement, dir: -1 | 1): void {
  let tabs = [...root.querySelectorAll<HTMLElement>('[data-page-tab]')];
  if (!tabs.length)
    tabs = [...(root.querySelector('[role="tablist"]')?.querySelectorAll<HTMLElement>('[role="tab"]:not([disabled])') ?? [])];
  tabs = tabs.filter(visible);
  if (!tabs.length) return;
  const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-current') === 'page');
  const next = tabs[(Math.max(0, at) + dir + tabs.length) % tabs.length];
  next?.click();
  next?.focus();
}

/** Build mode's d-pad: left/right the next piece in the tab, up/down the next tab (its first piece). */
function buildNav(dir: Dir): void {
  const bar = document.querySelector<HTMLElement>('#ui .ll-build-bar');
  if (!bar) return;
  if (dir === 'up' || dir === 'down') {
    const tabs = [...bar.querySelectorAll<HTMLElement>('[role="tab"]')];
    const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    tabs[(at + (dir === 'down' ? 1 : -1) + tabs.length) % tabs.length]?.click();
    return queueMicrotask(() => bar.querySelector<HTMLElement>('.ll-piece')?.click());
  }
  const cards = [...bar.querySelectorAll<HTMLElement>('.ll-piece')];
  const at = cards.findIndex((c) => c.getAttribute('aria-pressed') === 'true');
  cards[(at + (dir === 'right' ? 1 : -1) + cards.length) % cards.length]?.click();
}

export function createPadReader(state: InputState): PadReader {
  let prev: boolean[] = [];
  let analog = false;
  let turning = false;
  let last = 0;
  let zoomAt = 0;
  let wasMenu = false;
  const repeat = new Map<Dir, number>();

  /** True when a direction should act now: on the press, then after a delay, then steadily. */
  const fire = (dir: Dir, held: boolean, now: number): boolean => {
    if (!held) {
      repeat.delete(dir);
      return false;
    }
    const due = repeat.get(dir);
    if (due === undefined) {
      repeat.set(dir, now + REPEAT_FIRST);
      return true;
    }
    if (now < due) return false;
    repeat.set(dir, now + REPEAT_NEXT);
    return true;
  };

  const releasePad = (): void => {
    prev.forEach((on, i) => on && state.keyUp(`Pad${i}`));
    if (analog) state.analog = null;
    analog = false;
    if (turning) state.turning = false;
    turning = false;
  };

  const menuNav = (pad: Gamepad, now: number, down: (i: number) => boolean): void => {
    const root = topDialog();
    const [lx = 0, ly = 0] = pad.axes;
    const held = (i: number): boolean => pressed(pad.buttons[i]);
    if (!root) return;
    if (fire('up', held(B.up) || ly < -0.6, now)) moveFocus(root, -1);
    if (fire('down', held(B.down) || ly > 0.6, now)) moveFocus(root, 1);
    if (fire('left', held(B.left) || lx < -0.6, now)) stepControl(root, -1);
    if (fire('right', held(B.right) || lx > 0.6, now)) stepControl(root, 1);
    if (down(B.a)) {
      const el = document.activeElement as HTMLElement | null;
      if (el && root.contains(el)) {
        if (!(el instanceof HTMLInputElement && el.type === 'range')) el.click();
      } else moveFocus(root, 0);
    }
    if (down(B.b)) state.tap('pause', 'gamepad'); // back: the game closes the open menu
    if (down(B.lb)) switchTab(root, -1);
    if (down(B.rb)) switchTab(root, 1);
  };

  const play = (pad: Gamepad, now: number, dt: number): void => {
    const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes.map(dead);
    if (lx || ly) {
      state.analog = { x: lx, y: -ly };
      state.mode = 'gamepad';
      analog = true;
    } else if (analog) {
      state.analog = null;
      analog = false;
    }
    if (rx) {
      state.addTurn(rx * TURN_SPEED * dt);
      state.turning = turning = true;
      state.mode = 'gamepad';
    } else if (turning) state.turning = turning = false;
    if (Math.abs(ry) > 0.6 && now >= zoomAt) {
      state.addWheel(Math.sign(ry) * 100); // down zooms out, like the wheel
      zoomAt = now + ZOOM_EVERY;
    }
  };

  /** Presses and releases as `Pad<n>` codes (in a menu only View and Menu reach the game), or to the Controls page. */
  const buttons = (now_: boolean[], capturing: boolean, menu: boolean): void =>
    now_.forEach((on, i) => {
      if (on && !prev[i]) {
        if (capturing) window.dispatchEvent(new CustomEvent(PAD_PRESS, { detail: `Pad${i}` }));
        else if (!menu || i === B.view || i === B.menu) state.keyDown(`Pad${i}`);
      } else if (!on && prev[i]) state.keyUp(`Pad${i}`);
    });

  return {
    poll(now, menu) {
      const pad = activePad();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (!pad) {
        if (prev.some(Boolean) || analog || turning) releasePad();
        prev = [];
        return;
      }
      if (menu !== wasMenu) {
        releasePad(); // nothing held carries across a menu opening or closing
        prev = prev.map(() => true); // a button still down must be let go before it counts again
        wasMenu = menu;
      }
      const now_ = pad.buttons.map(pressed);
      const down = (i: number): boolean => !!now_[i] && !prev[i];
      const capturing = document.querySelector('#ui [data-capturing="pad"]') !== null;
      buttons(now_, capturing, menu);
      if (now_.some(Boolean)) state.mode = 'gamepad';
      if (menu && !capturing) menuNav(pad, now, down);
      else if (!menu) {
        play(pad, now, dt);
        for (const [dir, i] of [
          ['up', B.up],
          ['down', B.down],
          ['left', B.left],
          ['right', B.right],
        ] as const)
          if (down(i)) buildNav(dir);
      }
      prev = now_;
    },
  };
}
