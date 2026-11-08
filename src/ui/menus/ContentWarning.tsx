import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { GoreLevel } from '../../core/settings';
import { Choice, useFocusTrap } from '../controls';
import { EN } from '../strings/en';
import { validPin, type SettingsStore } from '../store';
import { GORE_OPTIONS } from './QuickSettings';

/**
 * First-launch content warning (GAME_PLAN D3): explains the blood, lets the player pick a level,
 * and optionally locks it with a PIN. The game waits behind it; Esc doesn't dismiss it.
 */
export function ContentWarning({ store, onDone }: { store: SettingsStore; onDone(): void }): JSX.Element {
  const W = EN.warning;
  const [gore, setGore] = useState<GoreLevel>(store.settings.value.gore);
  const [lock, setLock] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const trap = useFocusTrap<HTMLDivElement>();
  const locked = store.locked;
  const start = (e: Event) => {
    e.preventDefault();
    if (lock && !validPin(pin)) return setError(EN.lock.badPin);
    if (!locked) store.update({ gore });
    if (lock) store.lock(pin);
    store.update({ contentWarningSeen: true });
    onDone();
  };
  return (
    <div class="ll-dialog-backdrop">
      <div
        class="ll-panel ll-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ll-cw-title"
        aria-describedby="ll-cw-body"
        data-ui-dialog
        ref={trap.ref}
        onKeyDown={trap.onKeyDown}
      >
        <form onSubmit={start}>
          <header>
            <h2 id="ll-cw-title">{W.title}</h2>
          </header>
          <p id="ll-cw-body" class="ll-note">
            {W.body}
          </p>
          <section class="ll-section">
            <h3>{EN.settings.gore}</h3>
            <Choice<GoreLevel>
              label={EN.settings.gore}
              value={gore}
              disabled={locked}
              onChange={(g) => setGore(g)}
              options={GORE_OPTIONS}
            />
            {locked ? (
              <p class="ll-note">{EN.lock.locked}</p>
            ) : (
              <label class="ll-row">
                <span>{W.lockLabel}</span>
                <input type="checkbox" checked={lock} onChange={(e) => setLock((e.currentTarget as HTMLInputElement).checked)} />
              </label>
            )}
            {lock && (
              <div class="ll-pin">
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  aria-label={EN.lock.pinLabel}
                  placeholder="••••"
                  value={pin}
                  onInput={(e) => setPin((e.currentTarget as HTMLInputElement).value.replace(/\D/g, ''))}
                />
                {error && (
                  <span class="ll-error" role="alert">
                    {error}
                  </span>
                )}
              </div>
            )}
          </section>
          <button type="submit" class="ll-btn primary">
            {W.start}
          </button>
        </form>
      </div>
    </div>
  );
}
