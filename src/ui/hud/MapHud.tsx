import type { JSX } from 'preact';
import { lazyComponent } from '../lazy';
import type { HudStore } from '../store';

/** The minimap (B32) loads with its drawing code after startup. */
const MiniLazy = lazyComponent(() => import('../map/Minimap').then((m) => m.Minimap));

export const MapIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="#9DB97A" />
    <path d="M9 4v14M15 6v14" stroke="#5f7a44" stroke-width="1.6" />
    <circle cx="12" cy="11" r="2.2" fill="#E8761C" />
  </svg>
);

/** The HUD's minimap (B32), under the top-right buttons; tapping it opens the Map tab. */
export function MapHud({ hud }: { hud: HudStore }): JSX.Element | null {
  const v = hud.map.value;
  if (!v || hud.layout.value.sizeClass === 'phone-portrait') return null;
  return <MiniLazy.Lazy v={v} phone={hud.layout.value.sizeClass.startsWith('phone')} open={() => hud.actions.open('map')} />;
}
