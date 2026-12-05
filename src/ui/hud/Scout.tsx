import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';
import { tip } from './tip';

const S = EN.scout;
const COMMANDS = ['follow', 'stay', 'guard', 'lure', 'fetch'] as const;

const DogIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 13c0-3 2-5 5-5h4l3-3 1 4c1 1 2 2 2 4v5h-2v-3h-2v3h-2v-3H9v3H7v-3c-1-.5-2-1.5-2-2Z" fill="#B97B47" />
    <circle cx="16.5" cy="9.5" r="0.9" fill="#1f1a17" />
  </svg>
);

/** The top bar's Scout button (B24): opens his command menu (G does too). */
export function ScoutButton({ hud }: { hud: HudStore }): JSX.Element | null {
  if (!hud.scout.value) return null;
  return (
    <button
      type="button"
      class={`ll-panel ll-ib ll-scout-btn${hud.scoutMenu.value ? ' on' : ''}`}
      data-ui-control
      aria-label={S.button}
      aria-expanded={hud.scoutMenu.value}
      {...tip(hud, S.button, 'G')}
      onClick={() => hud.actions.scout.toggle()}
    >
      {DogIcon}
    </button>
  );
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }): JSX.Element {
  return (
    <i class="ll-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <i style={{ width: `${Math.round((value / max) * 100)}%`, background: color }} />
    </i>
  );
}

/**
 * Scout's card and command menu (B24, mockup 17). The card (desktop) shows his command, what he's
 * doing, health, bond and hunger; the menu (G or the Scout button) has the five commands, 1–5 on a
 * keyboard, with lure and fetch greyed while they recharge. Never pauses the game.
 */
export function ScoutPanel({ hud }: { hud: HudStore }): JSX.Element | null {
  const s = hud.scout.value;
  if (!s) return null;
  const open = hud.scoutMenu.value;
  return (
    <section
      class={`ll-panel ll-scout${open ? ' open' : ''}${s.limping ? ' hurt' : ''}`}
      aria-label={S.title}
      data-ui-control={open || undefined}
    >
      <header>
        <b>{S.name}</b>
        <span class="ll-scout-doing">{`${S.commands[s.command] ?? s.command} · ${S.doing[s.doing] ?? s.doing}`}</span>
      </header>
      <div class="ll-scout-stats">
        <span>{S.health}</span>
        <Bar label={S.health} value={s.hp} max={s.hpMax} color="var(--ll-health)" />
        <span>{S.bond}</span>
        <span class="ll-scout-bond">
          <Bar label={S.bond} value={s.bondShare * 100} max={100} color="var(--ll-accent, #e8833a)" />
          <small>{S.level(s.level, s.bond)}</small>
        </span>
        <span>{S.hunger}</span>
        <small class={s.hungry ? 'low' : ''}>{s.hunger}</small>
      </div>
      {open && (
        <div class="ll-scout-cmds" role="group" aria-label={S.title}>
          {COMMANDS.map((c, i) => {
            const wait = c === 'lure' ? s.lureIn : c === 'fetch' ? s.fetchIn : 0;
            return (
              <button
                key={c}
                type="button"
                class={`ll-btn${s.command === c ? ' primary' : ''}`}
                aria-pressed={s.command === c}
                disabled={wait > 0 || s.limping}
                title={wait > 0 ? S.ready(Math.ceil(wait)) : S.tips[c]}
                onClick={() => hud.actions.scout.command(c)}
              >
                <kbd>{i + 1}</kbd>
                {S.commands[c]}
              </button>
            );
          })}
          <p class="ll-note">{S.keyHint}</p>
        </div>
      )}
    </section>
  );
}
