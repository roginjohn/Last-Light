import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';
import { MapIcon } from './MapHud';
import { ScoutButton } from './Scout';
import { tip } from './tip';

/* The top-right buttons (M1, mockups 36/37), split from Hud.tsx in B59 when they gained tooltips. */

const BagIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="5" y="7" width="14" height="13" rx="3" fill="#B97B47" />
    <path d="M9 7V5.5a3 3 0 0 1 6 0V7" fill="none" stroke="#7a4f2b" stroke-width="2" />
    <rect x="8" y="11" width="8" height="4" rx="1" fill="#8a5a33" />
  </svg>
);
const PauseIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor" />
    <rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor" />
  </svg>
);

const LightIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="10" width="10" height="5" rx="1.5" fill="currentColor" />
    <path d="M13 9 L18 6 V19 L13 16 Z" fill="currentColor" />
    <path class="ll-beam" d="M19 8 L23 6 M19 12.5 H23 M19 17 L23 19" stroke="#f2c14b" stroke-width="1.6" stroke-linecap="round" />
  </svg>
);

/** The flashlight button (B15, the L key): on or off, with the battery left as a bar. */
function LightButton({ hud }: { hud: HudStore }): JSX.Element | null {
  const l = hud.light.value;
  if (!l) return null;
  const label = `${EN.top.light}: ${l.on ? EN.top.on : EN.top.off}, ${EN.top.battery(Math.round(l.charge * 100), l.spares)}`;
  return (
    <button
      type="button"
      class={`ll-panel ll-ib ll-light${l.on ? ' on' : ''}`}
      data-ui-control
      aria-label={label}
      aria-pressed={l.on}
      {...tip(hud, EN.top.light, 'L')}
      onClick={() => hud.actions.light()}
    >
      {LightIcon}
      <i class="ll-charge" aria-hidden="true">
        <i style={{ width: `${Math.round(l.charge * 100)}%` }} />
      </i>
    </button>
  );
}

/** Top-right buttons (M1, mockups 36/37): the Tab and Esc keys as buttons, on every device; the flashlight (B15). */
const BuildIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 20 L13 11" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
    <path d="M11 5 L18 3 L21 6 L19 13 L15 9 Z" fill="currentColor" />
  </svg>
);

export function TopButtons({ hud }: { hud: HudStore }): JSX.Element {
  // In portrait the game is paused behind the rotate card: only the menus (bag, pause) stay.
  const play = hud.layout.value.sizeClass !== 'phone-portrait';
  return (
    <div class="ll-top">
      {play && hud.actions.build.available() && (
        <button
          type="button"
          class="ll-panel ll-ib"
          data-ui-control
          aria-label={EN.build.open}
          {...tip(hud, EN.build.open, 'B')}
          onClick={() => hud.actions.build.toggle()}
        >
          {BuildIcon}
        </button>
      )}
      {play && <LightButton hud={hud} />}
      {play && <ScoutButton hud={hud} />}
      {/* Phones open the map from the clock or the minimap: the top strip has no room for another button (B32). */}
      {hud.hasMap.value && !hud.layout.value.sizeClass.startsWith('phone') && (
        <button
          type="button"
          class="ll-panel ll-ib"
          data-ui-control
          aria-label={EN.top.map}
          {...tip(hud, EN.top.map, 'M')}
          onClick={() => hud.actions.open('map')}
        >
          {MapIcon}
        </button>
      )}
      {hud.inventory.value && (
        <button
          type="button"
          class="ll-panel ll-ib"
          data-ui-control
          aria-label={EN.top.inventory}
          {...tip(hud, EN.top.inventory, 'Tab')}
          onClick={() => hud.actions.open('inventory')}
        >
          {BagIcon}
        </button>
      )}
      <button
        type="button"
        class="ll-panel ll-ib"
        data-ui-control
        aria-label={EN.top.pause}
        {...tip(hud, EN.top.pause, 'Esc')}
        onClick={() => hud.actions.open('settings')}
      >
        {PauseIcon}
      </button>
    </div>
  );
}
