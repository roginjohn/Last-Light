/**
 * Photo mode's frame and logo (B54, mockup 21): a dark border and the game's name with the day and
 * the place in the bottom-right corner. Drawn the same way over the live view and into the PNG, so
 * the preview is the shot. `w`×`h` are the drawing's pixels.
 */
export interface FrameLayout {
  border: number;
  title: { x: number; y: number; size: number };
  caption: { x: number; y: number; size: number };
}

export function frameLayout(w: number, h: number): FrameLayout {
  const short = Math.min(w, h);
  const border = Math.round(short * 0.022);
  const size = Math.round(short * 0.06);
  const pad = border + Math.round(short * 0.035);
  const captionSize = Math.max(8, Math.round(size * 0.36));
  return {
    border,
    title: { x: w - pad, y: h - pad - captionSize * 1.6, size },
    caption: { x: w - pad, y: h - pad, size: captionSize },
  };
}

const FONT = "'Outfit', 'Segoe UI', system-ui, -apple-system, sans-serif";

export function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, caption: string): void {
  const L = frameLayout(w, h);
  ctx.save();
  ctx.fillStyle = '#15120f';
  const b = L.border;
  ctx.fillRect(0, 0, w, b);
  ctx.fillRect(0, h - b, w, b);
  ctx.fillRect(0, 0, b, h);
  ctx.fillRect(w - b, 0, b, h);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.round(L.title.size * 0.25);
  ctx.fillStyle = '#f4efe6';
  ctx.font = `800 ${L.title.size}px ${FONT}`;
  ctx.fillText('LAST LIGHT', L.title.x, L.title.y);
  ctx.font = `700 ${L.caption.size}px ${FONT}`;
  ctx.fillStyle = 'rgba(244, 239, 230, 0.85)';
  ctx.fillText(caption.toUpperCase(), L.caption.x, L.caption.y);
  ctx.restore();
}
