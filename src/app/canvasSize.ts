/** Where a size is applied: the renderer's pixel ratio, the view's size and its render scale. */
export interface SizeTarget {
  setPixelRatio(ratio: number): void;
  resize(width: number, height: number): void;
  setRenderScale(scale: number): void;
}

/**
 * Canvas size and render scale, applied at the start of a drawn frame (the iPhone flicker fix, ADR 0066).
 *
 * Resizing a WebGL canvas clears it, and a cleared canvas that reaches the screen before the next
 * draw is a black frame. So:
 * - **Requests wait for the next drawn frame** and are applied just before its draw, which paints
 *   over the cleared buffer. Several in one frame (a resize event and the layout watcher, say) cost one.
 * - **Only a real change touches the canvas.** Setting its size, even to the same size, reallocates it.
 * - **Dynamic resolution never resizes the canvas**: its scale goes to the view, which draws smaller
 *   offscreen and stretches the picture over the canvas (`WorldView.setRenderScale`).
 */
export class DeferredSize {
  private dirty = true;
  private ratio = 0;
  private width = 0;
  private height = 0;
  /** Canvas reallocations so far (debug, tests). */
  resizes = 0;
  /** A render scale pinned by the debug hook (tests), over dynamic resolution's; null when not pinned. */
  pinned: number | null = null;

  pin(scale: number | null): void {
    this.pinned = scale === null ? null : Math.min(1, Math.max(0.5, scale));
    this.dirty = true;
  }

  /** Asks for the size to be applied at the start of the next drawn frame. */
  request(): void {
    this.dirty = true;
  }

  get pending(): boolean {
    return this.dirty;
  }

  /** Applies a pending request: resizes the canvas only if its size or pixel ratio changed; always passes the scale on. */
  apply(target: SizeTarget, ratio: number, width: number, height: number, scale: number): void {
    if (!this.dirty) return;
    this.dirty = false;
    if (ratio !== this.ratio || width !== this.width || height !== this.height) {
      this.ratio = ratio;
      this.width = width;
      this.height = height;
      target.setPixelRatio(ratio);
      target.resize(width, height);
      this.resizes++;
    }
    target.setRenderScale(scale);
  }
}
