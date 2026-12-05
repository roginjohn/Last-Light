import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { useFocusTrap } from '../controls';
import type { HudStore } from '../store';
import './ending.css';

/** The ending's text (B39). */
const E = {
  won: 'Rescued',
  wonLead: (nights: number) => `The helicopter lifts off over Pinewood Hollow. You held out ${nights} night${nights === 1 ? '' : 's'}.`,
  lost: 'The run is over',
  lostLead: (nights: number) => `You went down after ${nights} night${nights === 1 ? '' : 's'}. Permadeath: this run ends here.`,
  masts: (n: number) => `${n} relay mast${n === 1 ? '' : 's'} repaired`,
  keep: 'Keep playing',
  newGame: 'New game',
};

/** The run's end (B39): rescued after the Final Night, or lost (permadeath). The game waits behind it. */
export function Ending({ hud, onClose }: { hud: HudStore; onClose: () => void }): JSX.Element | null {
  const v = hud.ending.value;
  // Focus starts on the main choice and stays in the card (B56: keyboard and gamepad).
  const trap = useFocusTrap<HTMLDivElement>();
  useEffect(() => void (v && trap.ref.current?.querySelector<HTMLElement>('[data-newgame]')?.focus()), [!!v]);
  if (!v) return null;
  return (
    <div class="ll-ending" role="dialog" aria-modal="true" aria-label={v.won ? E.won : E.lost} ref={trap.ref} onKeyDown={trap.onKeyDown}>
      <section class="ll-panel ll-ending-card">
        <h2>{v.won ? E.won : E.lost}</h2>
        <p>{v.won ? E.wonLead(v.nights) : E.lostLead(v.nights)}</p>
        <p class="ll-note">{E.masts(v.masts)}</p>
        <div class="ll-save-row">
          {v.won && (
            <button type="button" class="ll-btn" onClick={onClose}>
              {E.keep}
            </button>
          )}
          <button type="button" class="ll-btn primary" onClick={() => hud.actions.saves.newGame()} data-newgame>
            {E.newGame}
          </button>
        </div>
      </section>
    </div>
  );
}
