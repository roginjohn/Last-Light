import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { actionLabel, codeLabel, mergeBindings, PAD_PRESS, rebind, type BindKind } from '../../platform/bindings';
import type { Action } from '../../platform/input';
import { EN_MENUS } from '../strings/enMenus';
import type { SettingsStore } from '../store';

const C = EN_MENUS.controls;
const ROWS = Object.keys(C.actions) as (keyof typeof C.actions)[];
/** Esc and the pad's Menu button always reach the pause menu, so nobody can lock themselves out. */
const FIXED = new Set<Action>(['pause']);

/**
 * The Controls page of the pause menu (B56, ADR 0061): every action with its key and its gamepad
 * button. Choosing one waits for the next key (Esc cancels) or pad button and binds it at once,
 * taking it from any action that had it. Reset puts every binding back.
 */
export function ControlsSettings({ store }: { store: SettingsStore }): JSX.Element {
  const overrides = store.settings.value.keyBindings;
  const bindings = mergeBindings(overrides);
  const [waiting, setWaiting] = useState<{ action: Action; kind: BindKind } | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!waiting) return;
    const done = (code: string): void => {
      const { overrides: next, taken } = rebind(overrides, waiting.action, code);
      store.update({ keyBindings: next });
      setWaiting(null);
      const from = taken.map((a) => C.actions[a as keyof typeof C.actions] ?? a).join(', ');
      setStatus(C.bound(C.actions[waiting.action as keyof typeof C.actions], codeLabel(code)) + (from ? C.taken(from) : ''));
    };
    const key = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopImmediatePropagation(); // the key belongs to the rebind, not the game or the menu
      if (e.code === 'Escape') return setWaiting(null);
      if (waiting.kind === 'keys') done(e.code);
    };
    const pad = (e: Event): void => {
      const code = (e as CustomEvent<string>).detail;
      if (waiting.kind === 'pad' && typeof code === 'string') done(code);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener(PAD_PRESS, pad);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener(PAD_PRESS, pad);
    };
  }, [waiting, overrides, store]);

  const cell = (action: Action, kind: BindKind): JSX.Element => {
    const now = actionLabel(bindings, action, kind);
    const device = kind === 'pad' ? C.gamepad : C.keyboard;
    const on = waiting?.action === action && waiting.kind === kind;
    return (
      <button
        type="button"
        class={`ll-btn ll-bind${on ? ' waiting' : ''}`}
        disabled={FIXED.has(action)}
        aria-label={C.change(C.actions[action as keyof typeof C.actions], device, now)}
        onClick={() => setWaiting(on ? null : { action, kind })}
      >
        {on ? (kind === 'pad' ? C.pressPad : C.press) : now}
      </button>
    );
  };

  return (
    <section class="ll-section ll-controls" data-capturing={waiting ? waiting.kind : undefined}>
      <p class="ll-note">{C.padNote}</p>
      <table class="ll-bind-table">
        <thead>
          <tr>
            <th scope="col">{C.action}</th>
            <th scope="col">{C.keyboard}</th>
            <th scope="col">{C.gamepad}</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((a) => (
            <tr key={a}>
              <th scope="row">{C.actions[a]}</th>
              <td>{cell(a, 'keys')}</td>
              <td>{cell(a, 'pad')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="ll-note">{waiting ? C.cancelHint : C.fixed}</p>
      <p class="ll-note" role="status" aria-live="polite">
        {status}
      </p>
      <button
        type="button"
        class="ll-btn"
        onClick={() => {
          store.update({ keyBindings: {} });
          setWaiting(null);
          setStatus(C.resetDone);
        }}
      >
        {C.reset}
      </button>
    </section>
  );
}
