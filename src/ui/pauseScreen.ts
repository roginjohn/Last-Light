/**
 * Minimal pause overlay (plain DOM). The full Preact UI with themes arrives in B11.
 */
export function createPauseOverlay(): { show(): void; hide(): void } {
  const el = document.createElement('div');
  el.id = 'pause';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Paused');
  el.innerHTML = '<div><strong>Paused</strong><span>Press Esc or P to resume</span></div>';
  Object.assign(el.style, {
    position: 'fixed',
    inset: '0',
    display: 'none',
    placeItems: 'center',
    background: 'rgba(20, 26, 23, 0.55)',
    color: '#F2EFE6',
    font: '600 16px/1.5 system-ui, sans-serif',
    textAlign: 'center',
    zIndex: '20',
  } satisfies Partial<CSSStyleDeclaration>);
  const card = el.firstElementChild as HTMLElement;
  Object.assign(card.style, {
    background: 'rgba(24, 30, 27, 0.9)',
    padding: '18px 26px',
    borderRadius: '16px',
    display: 'grid',
    gap: '4px',
  });
  (card.lastElementChild as HTMLElement).style.cssText = 'font-weight:500;font-size:13px;color:#C3C7BE';
  document.body.appendChild(el);
  return {
    show: () => (el.style.display = 'grid'),
    hide: () => (el.style.display = 'none'),
  };
}
