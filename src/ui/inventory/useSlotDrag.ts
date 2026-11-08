import { useEffect, useRef, useState } from 'preact/hooks';
import { refOf, type Ref } from './Slot';
import type { SlotView } from './types';

/** A finger must rest this long on an item before it can be dragged (MOBILE_PLAN §5.3); moving sooner scrolls. */
const LONG_PRESS_MS = 300;
/** A finger that moves this far (px) before the long press is a scroll, not a drag. */
const TOUCH_SLOP = 8;
/** A mouse drag starts after this many px. */
const MOUSE_START = 5;

interface Drag {
  from: Ref;
  x: number;
  y: number;
  touch: boolean;
  active: boolean;
  timer: number;
}

/**
 * Dragging items between slots. With a mouse the drag starts after a few pixels; with a finger only
 * after a 300 ms long press, so a quick swipe still scrolls the grid. While a finger drags, the
 * page and the panel don't scroll. Returns `start` (call on pointerdown over a filled slot) and the
 * ghost to draw under the pointer.
 */
export function useSlotDrag(
  slotAt: (r: Ref) => SlotView | null,
  drop: (from: Ref, to: Ref) => void,
): { start(e: PointerEvent, r: Ref): void; ghost: { s: SlotView; x: number; y: number } | null } {
  const drag = useRef<Drag | null>(null);
  const [ghost, setGhost] = useState<{ s: SlotView; x: number; y: number } | null>(null);
  const show = (d: Drag, x: number, y: number) => {
    const s = slotAt(d.from);
    if (s) setGhost({ s, x, y });
  };
  const cancel = () => {
    if (drag.current) clearTimeout(drag.current.timer);
    drag.current = null;
    setGhost(null);
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dist = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (!d.active && d.touch) {
        if (dist > TOUCH_SLOP) cancel(); // a scroll, not a drag
        return;
      }
      if (!d.active && dist < MOUSE_START) return;
      d.active = true;
      show(d, e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const d = drag.current;
      cancel();
      if (!d?.active) return;
      const to = refOf(document.elementFromPoint(e.clientX, e.clientY));
      if (to) drop(d.from, to);
    };
    // A finger that is dragging an item must not scroll the panel underneath.
    const touchMove = (e: TouchEvent) => {
      if (drag.current?.active && e.cancelable) e.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', touchMove);
    };
  });

  const start = (e: PointerEvent, from: Ref) => {
    cancel();
    const d: Drag = { from, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', active: false, timer: 0 };
    if (d.touch)
      d.timer = window.setTimeout(() => {
        d.active = true;
        show(d, d.x, d.y);
        navigator.vibrate?.(10);
      }, LONG_PRESS_MS);
    drag.current = d;
  };
  return { start, ghost };
}
