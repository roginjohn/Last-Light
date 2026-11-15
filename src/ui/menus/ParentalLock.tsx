import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { EN_MENUS } from '../strings/enMenus';
import { validPin, type SettingsStore } from '../store';

/**
 * Parental lock controls (GAME_PLAN D3): lock the blood setting behind a 4-digit PIN, or unlock it
 * with the same PIN. Shown under the blood choice in quick settings.
 */
export function ParentalLock({ store }: { store: SettingsStore }): JSX.Element {
  const locked = store.settings.value.parentalPin !== '';
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    setPin('');
    setError('');
  };
  const submit = (e: Event) => {
    e.preventDefault();
    if (!validPin(pin)) return setError(EN_MENUS.lock.badPin);
    if (locked ? store.unlock(pin) : store.lock(pin)) return close();
    setError(EN_MENUS.lock.wrongPin);
  };
  if (!open)
    return (
      <div class="ll-pin">
        {locked && <span class="ll-note">{EN_MENUS.lock.locked}</span>}
        <button type="button" class="ll-btn" onClick={() => setOpen(true)}>
          {locked ? EN_MENUS.lock.unlockButton : EN_MENUS.lock.lockButton}
        </button>
      </div>
    );
  return (
    <form class="ll-pin" onSubmit={submit}>
      <input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        aria-label={EN_MENUS.lock.pinLabel}
        placeholder="••••"
        value={pin}
        onInput={(e) => setPin((e.currentTarget as HTMLInputElement).value.replace(/\D/g, ''))}
        ref={input}
      />
      <button type="submit" class="ll-btn primary">
        {locked ? EN_MENUS.lock.confirmUnlock : EN_MENUS.lock.confirmLock}
      </button>
      <button type="button" class="ll-btn" onClick={close}>
        {EN_MENUS.lock.cancel}
      </button>
      {error && (
        <span class="ll-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
