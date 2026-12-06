# ADR 0066: The canvas is never resized for dynamic resolution (the iPhone flicker, B61)

- **Status:** Accepted (B61 · Audit, 2026-12-06).

## Context
You reported the screen flickering on an iPhone 17 Pro Max. The audit looked for the cause, not a workaround. The full investigation is in [`docs/AUDIT.md`](../AUDIT.md) §D.

**What a resize does.** Setting a WebGL canvas's size (`canvas.width` / `height`) reallocates its drawing buffer, and the new buffer is empty. The game's canvas is opaque, so empty means black. If the page reaches the screen before the next draw fills that buffer, the player sees a black frame.

Small pages, each run 30–40 times and screenshotted, showed:

| What the page does | Chromium | WebKit (Safari's engine) |
|---|---|---|
| draws every frame, never resizes | always the picture | always the picture |
| draws, **then** resizes (every 10th frame) | black on ~20% of samples | black on ~23% |
| resizes, **then** draws (every 10th frame) | always the picture | **black on ~10%** |
| resizes an offscreen buffer every frame and draws it onto a canvas of fixed size | always the picture | always the picture |

So in Chromium a resize is safe only if it comes before that frame's draw. In WebKit, nearly every canvas resize can put a black frame on screen, whatever the order. The only safe way is not to resize the canvas.

**What the game did** (`app/game.ts`, until B60):
- **Dynamic resolution** applied its scale through the canvas: `renderer.setPixelRatio(ratio × scale)`. Every scale step reallocated the canvas, and it did so *after* `view.render()` in the same frame. So the frame just drawn was thrown away, in every browser.
- Every call to `resize()` reallocated the canvas **twice**: `setPixelRatio` and `setSize` each write the size. It did this even when nothing had changed.
- Each layout change called `resize()` twice: once from the window's `resize` event, and once from `watchLayout`'s own animation frame, which runs after the game's frame has drawn.

The phone tier runs dynamic resolution (`QUALITY_PRESETS.mobile.dynamicResolution`). iPhones report "Apple GPU", so it's on for every iPhone. Measured in emulated WebKit with the iPhone 17 Pro Max profile:
- 9 scale changes in 20 seconds of play, each a reallocation. The emulator's software GPU makes this more frequent than a real phone.
- 4 reallocations for each Safari-toolbar-style viewport change.

On a real iPhone, scale changes come from:
- **Thermal throttling**, and heavy scenes such as night hordes.
- **Low Power Mode.** Safari caps pages at 30 frames a second, which the governor reads as late frames. It steps down four times in about 3 s, then probes back up every 3 s: about a dozen scale changes in the first half minute, each one a black flash.

## Decision
1. **Dynamic resolution scales an offscreen picture, never the canvas.** `WorldView.setRenderScale(s)`:
   - **At 1**, the scene draws straight to the canvas, as before.
   - **Below 1**, it draws into an offscreen buffer at `s` × the canvas size, then the output pass stretches it over the canvas. This reuses `render/post.ts`'s pipeline with `ao: false`, MSAA where the tier antialiases, and the same tone mapping and colour output, so the look is unchanged.
   - **On High**, the existing post-processing takes the scale itself (`PostPipeline.setScale`).
   - **Loading:** the pipeline's code is the existing lazy post chunk, loaded the first time the scale drops below 1. Until it arrives, frames simply draw at full size.
2. **Canvas size changes wait for the next drawn frame, and only a real change touches the canvas** (`app/canvasSize.ts`, `DeferredSize`):
   - Resize events, the layout watcher, photo mode and the governor only *ask*.
   - The frame applies the request just before its draw, which paints over the fresh buffer.
   - Many asks in one frame cost one resize. A request with the same size and pixel ratio leaves the canvas alone.
   - A frame skipped by the battery saver or the 10 fps menu pacing leaves the request for the next drawn one, so the old picture stays up, slightly stretched, instead of going black.
3. **Tests and a debug hook:**
   - `__lastLight.renderScale(s | null)` pins a scale.
   - The overlay reports `render.canvasResizes` and `render.scaled`.
   - `tests/mobile/display.spec.ts` runs on the Android and iPhone 17 Pro Max projects. Across five scale changes the canvas keeps its size and is never black, and the reallocation count stays flat. Layout events with no size change reallocate nothing, and a real one reallocates once.
   - `app/canvasSize.test.ts` unit-tests the rules.

## Consequences
- A scale change no longer shows a black frame, in any browser. The canvas is reallocated only when its CSS size or pixel ratio really changes: rotation, a toolbar, photo mode. That's once per change instead of four times.
- Below scale 1 a frame costs one more pass, a stretch over the full canvas: one texture read per pixel. The scene itself draws at s² of the pixels, so dropping the scale still saves most of the cost. At scale 1 nothing changes.
- On WebKit a real layout change can still show one black frame; that comes with resizing the canvas at all. It happens only when the screen itself changes shape.
- **Not proven on a device.** It is fixed in WebKit and Chromium emulation, and the root cause is shown by measurement. Only a real iPhone confirms that the flicker you saw is gone; checking that is in the G6 list.
