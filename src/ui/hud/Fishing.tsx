import type { JSX } from 'preact';
import { EN } from '../strings/en';
import type { HudStore } from '../store';

const F = EN.fishing;
const pct = (x: number) => `${(Math.max(0, Math.min(1, x)) * 100).toFixed(1)}%`;

/**
 * The fishing panel (B27, mockup 28): waiting, a bite, then the tension bar while reeling — slack on
 * the left, the sweet spot in green, too tight on the right — with how far the fish has come in.
 * Quick fishing shows only that. The last catch (or what got away) stays a moment after.
 */
export function FishingPanel({ hud }: { hud: HudStore }): JSX.Element | null {
  const v = hud.fishing.value;
  if (!v) return null;
  const bar = v.phase === 'fight' && !v.quick;
  return (
    <div class={`ll-panel ll-fishing ${v.phase}`} role="status" aria-live="polite">
      <strong>{v.title}</strong>
      {v.detail && <span>{v.detail}</span>}
      {bar && (
        <div
          class="ll-tension"
          role="meter"
          aria-label={F.reel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(v.tension * 100)}
        >
          <i class="sweet" style={{ left: pct(v.lo), width: pct(v.hi - v.lo) }} />
          <i class="mark" style={{ left: pct(v.tension) }} />
          <small>
            <b>{F.slack}</b>
            <b>{F.sweet}</b>
            <b>{F.tight}</b>
          </small>
        </div>
      )}
      {v.phase === 'fight' && (
        <i
          class="ll-bar"
          role="progressbar"
          aria-label={v.title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(v.progress * 100)}
        >
          <i style={{ width: pct(v.progress) }} />
        </i>
      )}
    </div>
  );
}
