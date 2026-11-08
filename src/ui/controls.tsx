import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  note?: string;
}

/**
 * A radio group (WAI-ARIA radio pattern): one tab stop, arrow keys move and select, Home/End jump.
 */
export function Choice<T extends string>(props: {
  label: string;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange(value: T): void;
  disabled?: boolean;
}): JSX.Element {
  const { label, value, options, onChange, disabled = false } = props;
  const onKeyDown = (e: KeyboardEvent) => {
    const i = options.findIndex((o) => o.value === value);
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    let next = -1;
    if (step) next = (i + step + options.length) % options.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = options.length - 1;
    if (next < 0 || disabled) return;
    e.preventDefault();
    const o = options[next];
    if (!o) return;
    onChange(o.value);
    const group = e.currentTarget as HTMLElement;
    queueMicrotask(() => group.querySelector<HTMLElement>(`[data-value="${o.value}"]`)?.focus());
  };
  return (
    <div class="ll-choice" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          data-value={o.value}
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.note && <small>{o.note}</small>}
        </button>
      ))}
    </div>
  );
}

export function Switch(props: { label: string; checked: boolean; onChange(v: boolean): void }): JSX.Element {
  return (
    <div class="ll-row">
      <span>{props.label}</span>
      <button
        type="button"
        class="ll-switch"
        role="switch"
        aria-label={props.label}
        aria-checked={props.checked}
        onClick={() => props.onChange(!props.checked)}
      />
    </div>
  );
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange(v: number): void;
}): JSX.Element {
  return (
    <label class="ll-row">
      <span>{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onInput={(e) => props.onChange(Number((e.currentTarget as HTMLInputElement).value))}
      />
    </label>
  );
}

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), [tabindex="0"]';

/**
 * Keeps keyboard focus inside a dialog: focuses its first control on open (the first inside
 * `start`, if given), wraps Tab and Shift+Tab, and puts focus back where it was on close.
 */
export function useFocusTrap<T extends HTMLElement>(start?: string): { ref: { current: T | null }; onKeyDown(e: KeyboardEvent): void } {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const root = ref.current;
    const first =
      (start && root?.querySelector(start)?.querySelector<HTMLElement>(FOCUSABLE)) || root?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    return () => {
      if (before && before !== document.body && document.contains(before)) before.focus();
      else (document.activeElement as HTMLElement | null)?.blur();
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current) return;
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0],
      last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !ref.current.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !ref.current.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  return { ref, onKeyDown };
}
