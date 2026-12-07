import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Credits } from '../menus/Help';
import { NewGameSetup } from '../newgame/NewGameSetup';
import { EN_OPENING as O } from '../strings/enOpening';
import type { HudStore } from '../store';
import './opening.css';

/**
 * The title (B65): Continue · Day N, New game, Settings and Credits over a live dusk scene of the
 * cabin. New game asks how to play first when there's a game to start over from.
 */
export function Title({ hud }: { hud: HudStore }): JSX.Element | null {
  const [page, setPage] = useState<'menu' | 'setup' | 'credits'>('menu');
  const v = hud.opening.value;
  if (!v || v.mode !== 'title') return null;
  const saves = hud.saves.value;
  const back = (
    <button type="button" class="ll-btn" onClick={() => setPage('menu')}>
      {O.back}
    </button>
  );
  return (
    <div class="ll-title" role="dialog" aria-modal="true" aria-labelledby="ll-title-name">
      <div class="ll-title-card">
        <h1 id="ll-title-name">{O.title}</h1>
        <p class="ll-title-tag">{O.tagline}</p>
        {page === 'menu' && (
          <nav class="ll-title-menu" aria-label={O.menu}>
            {v.day !== null && (
              <button type="button" class="ll-btn primary" data-opening="continue" autoFocus onClick={() => hud.actions.opening.go()}>
                {O.continue(v.day)}
              </button>
            )}
            <button
              type="button"
              class={`ll-btn${v.day === null ? ' primary' : ''}`}
              data-opening="new"
              autoFocus={v.day === null}
              onClick={() => (v.setup && saves ? setPage('setup') : hud.actions.opening.fresh())}
            >
              {O.newGame}
            </button>
            <button type="button" class="ll-btn" data-opening="settings" onClick={() => hud.actions.open('settings')}>
              {O.settings}
            </button>
            <button type="button" class="ll-btn" data-opening="credits" onClick={() => setPage('credits')}>
              {O.credits}
            </button>
          </nav>
        )}
        {page === 'setup' && saves && (
          <NewGameSetup start={(run, map) => hud.actions.saves.newGame(run, map)} cancel={() => setPage('menu')} maps={saves.maps} />
        )}
        {page === 'credits' && (
          <div class="ll-title-credits">
            <Credits />
            {back}
          </div>
        )}
      </div>
    </div>
  );
}
