import type { JSX } from 'preact';
import { NewGameSetup } from '../newgame/NewGameSetup';
import { useState } from 'preact/hooks';
import { EN_MENUS } from '../strings/enMenus';
import type { HudStore } from '../store';

const S = EN_MENUS.saves;

type SavesView = NonNullable<HudStore['saves']['value']>;
type SaveActions = HudStore['actions']['saves'];

/** Your maps (B52): each keeps its own save; Continue switches to another (this game is saved first). */
function Maps({ v, a }: { v: SavesView; a: SaveActions }): JSX.Element | null {
  if (v.maps.length < 2) return null;
  return (
    <div class="ll-save-maps" data-testid="save-maps">
      <p class="ll-note">
        <strong>{S.maps}</strong> · {S.carry}
      </p>
      {v.maps.map((m) => (
        <div key={m.id} class="ll-save-row ll-save-map">
          <span>
            <b>{m.name}</b> · {S.mapDay(m.current ? v.day : m.day)}
          </span>
          {m.current ? (
            <span class="ll-note">{S.playing}</span>
          ) : (
            m.day !== null && (
              <button type="button" class="ll-btn" onClick={() => a.switchMap(m.id)} data-switch={m.id}>
                {S.play}
              </button>
            )
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * The pause menu's Save page (B21): when the game last saved, Save now (only at quiet moments),
 * Export and Import a save file, your maps (B52), and New game (asks first).
 */
export function SavePage({ v, a }: { v: SavesView; a: SaveActions }): JSX.Element {
  const [confirm, setConfirm] = useState(false);
  const ago = v.savedAt ? Math.floor((Date.now() - v.savedAt) / 60_000) : 0;
  return (
    <div class="ll-save">
      <p role="status" data-saved-at={v.savedAt ?? undefined}>
        <strong>{v.savedAt ? S.saved(v.day, S.ago(ago)) : S.never}</strong>
      </p>
      {v.problem && <p class="ll-save-problem">{v.problem}</p>}
      {v.update && (
        <div class="ll-save-row" data-testid="save-update">
          <span>{S.update}</span>
          <button type="button" class="ll-btn primary" disabled={!!v.blocked} onClick={a.restart}>
            {S.restart}
          </button>
        </div>
      )}
      <p class="ll-note">{S.auto}</p>
      <div class="ll-save-row">
        <button type="button" class="ll-btn primary" disabled={!!v.blocked} onClick={a.save}>
          {S.saveNow}
        </button>
        {v.blocked && <span class="ll-note">{v.blocked}</span>}
      </div>
      <div class="ll-save-row">
        <button type="button" class="ll-btn" onClick={a.exportFile}>
          {S.exportFile}
        </button>
        <label class="ll-btn ll-file">
          {S.importFile}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = (e.currentTarget as HTMLInputElement).files?.[0];
              if (f) a.importFile(f);
            }}
          />
        </label>
      </div>
      <p class="ll-note">{S.exportHelp}</p>
      {v.kept !== null && (
        <p class="ll-note" data-kept={String(v.kept)}>
          {v.kept ? S.kept : S.atRisk}
        </p>
      )}
      <Maps v={v} a={a} />
      {confirm ? (
        <NewGameSetup start={(run, map) => a.newGame(run, map)} cancel={() => setConfirm(false)} maps={v.maps} />
      ) : (
        <button type="button" class="ll-btn" onClick={() => setConfirm(true)}>
          {S.newGame}
        </button>
      )}
    </div>
  );
}
