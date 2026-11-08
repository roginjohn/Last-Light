import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';

/** Portrait on a phone (M1, MOBILE_PLAN §3.3): play is paused behind this card; menus still work. */
export function RotateCard({ hud }: { hud: HudStore }): JSX.Element | null {
  if (hud.layout.value.sizeClass !== 'phone-portrait' || hud.menu.value !== 'none') return null;
  return (
    <div class="ll-rotate" role="alertdialog" aria-labelledby="ll-rot-title" aria-describedby="ll-rot-body">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="3" width="8" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
        <path d="M4 17a8 8 0 0 0 13 3" fill="none" stroke="#e8782a" stroke-width="2" stroke-linecap="round" />
        <path d="M17 23v-3h-3" fill="none" stroke="#e8782a" stroke-width="2" stroke-linecap="round" />
      </svg>
      <strong id="ll-rot-title">{EN.rotate.title}</strong>
      <span id="ll-rot-body">{EN.rotate.body}</span>
    </div>
  );
}
