import type { GameStats } from '../app/game';

/**
 * Debug overlay (dev-only, BUILD_PLAN.md §4.3). Loaded on demand with `?debug=1` (or in `npm run dev`).
 * F3 toggles it. Shows the numbers the performance budgets are measured against.
 */
export function attachDebugOverlay(getStats: () => Readonly<GameStats>): () => void {
  const el = document.createElement('pre');
  el.id = 'debug-overlay';
  Object.assign(el.style, {
    position: 'fixed',
    top: '10px',
    right: '10px',
    margin: '0',
    padding: '8px 10px',
    background: 'rgba(16, 20, 18, 0.82)',
    color: '#DADDD4',
    font: '12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace',
    borderRadius: '10px',
    zIndex: '30',
    pointerEvents: 'none',
    whiteSpace: 'pre',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  // Read-only hook for automated tests and manual debugging in the console.
  (window as Window & { __lastLight?: { stats: () => Readonly<GameStats> } }).__lastLight = { stats: getStats };

  const render = (): void => {
    const s = getStats();
    el.textContent = [
      `fps        ${s.fps.toFixed(0)}`,
      `frame      ${s.frameMs.toFixed(2)} ms`,
      `sim/tick   ${s.simMsPerTick.toFixed(3)} ms`,
      `tick       ${s.tick}${s.paused ? '  (paused)' : ''}`,
      `draws      ${s.drawCalls}`,
      `triangles  ${s.triangles}`,
      `entities   ${s.entities}`,
      `focus      ${s.focus.x.toFixed(2)}, ${s.focus.z.toFixed(2)}`,
      `tier       ${s.tier}`,
      `seed       ${s.seed}`,
      `features   ${s.features.join(', ') || '—'}`,
    ].join('\n');
  };
  render();
  const interval = window.setInterval(render, 250);
  const onKey = (e: KeyboardEvent): void => {
    if (e.code === 'F3') el.style.display = el.style.display === 'none' ? 'block' : 'none';
  };
  window.addEventListener('keydown', onKey);
  return () => {
    window.clearInterval(interval);
    window.removeEventListener('keydown', onKey);
    el.remove();
  };
}
