import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';

const F = EN.farming;
const pct = (x: number) => `${Math.round(Math.max(0, Math.min(1, x)) * 100)}%`;

/**
 * The plot card (B28, mockup 27; fields and greenhouses B42) while Rook stands at a plot: the crop, its
 * growth and water, the expected harvest, the soil and the weather's risks; on an empty bed, the seeds on hand (tap one to choose it; E plants).
 */
export function GardenCard({ hud, place }: { hud: HudStore; place: 'top' | 'right' }): JSX.Element | null {
  const v = hud.garden.value;
  // Phones show it at the top centre, clear of the touch controls; desktops in the right column.
  if (!v || hud.layout.value.sizeClass.startsWith('phone') !== (place === 'top')) return null;
  return (
    <div class="ll-panel ll-garden" role="group" aria-label={v.title}>
      <strong>{v.title}</strong>
      <span class={v.alert ? 'alert' : ''}>{v.status}</span>
      {v.growth >= 0 && (
        <label>
          <small>{`${F.growth} ${pct(v.growth)}`}</small>
          <i class="ll-bar grow">
            <i style={{ width: pct(v.growth) }} />
          </i>
        </label>
      )}
      <label>
        <small>{`${F.water} ${pct(v.water)}`}</small>
        <i class="ll-bar water">
          <i style={{ width: pct(v.water) }} />
        </i>
      </label>
      {v.yield && <small>{v.yield}</small>}
      {v.soil && <small class="ll-soil">{v.soil}</small>}
      {v.risk && <small class="ll-risk">{v.risk}</small>}
      {v.seeds && v.seeds.length > 0 && (
        <div class="ll-seeds" role="radiogroup" aria-label={F.seeds} data-ui-control>
          {v.seeds.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.selected}
              class={s.selected ? 'on' : ''}
              onClick={() => hud.actions.farming.choose(s.id)}
            >
              {`${s.name} ×${s.count}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
