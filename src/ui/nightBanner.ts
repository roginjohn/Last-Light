/** What the banner shows; the night feature fills it from the sim each frame. */
export interface NightStatus {
  phase: 'dusk' | 'wave' | 'gap' | 'dawn';
  wave: number;
  waves: number;
  timeLeft: number;
  alive: number;
  wallsStanding: number;
  wallsTotal: number;
  /** A damaged wall is within reach: show the repair hint. */
  canRepair: boolean;
  repairing: boolean;
  backpack: boolean;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The banner's headline and detail lines for a status (pure, so it's unit-tested). */
export function nightText(s: NightStatus): { title: string; detail: string; hint: string } {
  const title =
    s.phase === 'dusk'
      ? `Dusk — they come in ${clock(s.timeLeft)}`
      : s.phase === 'wave'
        ? `Wave ${s.wave + 1} of ${s.waves}`
        : s.phase === 'gap'
          ? `Wave ${s.wave + 1} survived — next in ${clock(s.timeLeft)}`
          : 'Dawn — you made it through the night';
  const walls = `Walls ${s.wallsStanding}/${s.wallsTotal}`;
  const detail = s.phase === 'wave' ? `${s.alive} left · ${walls}` : walls;
  const hint = s.repairing ? 'Repairing…' : s.canRepair ? 'Hold E to repair' : s.backpack ? 'Your backpack is where you fell' : '';
  return { title, detail, hint };
}

/**
 * Night banner (B10, plain DOM until the Preact HUD in B11): phase and countdown at the top, walls
 * and zombies left, and a context hint (repair, backpack). Only touches the DOM when text changes.
 */
export function createNightBanner(): { update(s: NightStatus): void; dispose(): void } {
  const el = document.createElement('div');
  el.id = 'night-banner';
  el.setAttribute('role', 'status');
  el.style.cssText =
    'position:fixed;top:14px;left:50%;transform:translateX(-50%);display:grid;justify-items:center;gap:2px;' +
    'padding:8px 18px;border-radius:14px;background:rgba(24,30,27,0.78);color:#F2EFE6;' +
    'font:600 15px/1.4 system-ui,sans-serif;text-align:center;pointer-events:none;z-index:5';
  const [title, detail, hint] = [0, 1, 2].map(() => el.appendChild(document.createElement('span')));
  if (detail) detail.style.cssText = 'font-weight:500;font-size:13px;color:#C3C7BE';
  if (hint) hint.style.cssText = 'font-weight:600;font-size:13px;color:#E8B04B';
  document.body.appendChild(el);
  let last = '';
  return {
    update(s) {
      const t = nightText(s);
      const key = `${t.title}|${t.detail}|${t.hint}`;
      if (key === last) return;
      last = key;
      if (title) title.textContent = t.title;
      if (detail) detail.textContent = t.detail;
      if (hint) {
        hint.textContent = t.hint;
        hint.style.display = t.hint ? '' : 'none';
      }
    },
    dispose: () => el.remove(),
  };
}
