# Last Light 1.0 audit (B61, 2026-12-06)

A full audit after the 1.0 release (B60): code, mechanics, performance, UI, errors, security, and the screen flickering you reported on an iPhone 17 Pro Max. The fixes are in B61; the flicker's decision record is [ADR 0066](adr/0066-canvas-size-and-flicker.md).

**How it was tested.** Everything here ran in this environment:
- desktop Chromium;
- Android Chromium emulation (Pixel 7, an iPhone-sized Chromium);
- WebKit (Safari's engine) with Playwright's iPhone 17 Pro Max profile (440 × 956 points at 3×);
- desktop WebKit.

WebGL here is a software renderer.

**No physical iPhone, iPad or Android device was available.** Wherever this report says "fixed", it means fixed and verified in emulation; real-device checks are listed in §F.

## A. Issues found

| # | Severity | Issue | Files | Root cause |
|---|---|---|---|---|
| 1 | **Critical** | **Black frames ("flicker") on iPhone**, and in any browser at every dynamic-resolution step | `src/app/game.ts`, `src/render/worldView.ts`, `src/platform/device.ts` (the caller) | Resizing a WebGL canvas empties its buffer (black on an opaque canvas). Dynamic resolution changed the canvas's pixel ratio *after* drawing each scale step. Every resize reallocated the canvas twice, even with no change. Each layout event resized twice, once in an animation frame after the game's draw. WebKit shows the empty buffer for nearly every reallocation. Details in §D. |
| 2 | Medium | Shadows crawl and shimmer as Rook walks, and pump while zooming | `src/render/lighting.ts` | The sun's shadow box was snapped to the texel grid in world X/Z. Its texels run along the light's own axes, so the map still moved by part of a texel whenever the camera did. The box's size followed the zoom continuously, resizing every texel each frame of a zoom. |
| 3 | Medium | A crafted save file could crash the tab on import | `src/save/codec.ts` | The import decompressed gzip with no size limit. A few kB can unpack to gigabytes (a "zip bomb"). The existing save was never at risk: import replaces it only after the checks. |
| 4 | Low | My own fix's lazy chunk failing to load (offline before it's cached) would have been an unhandled rejection | `src/render/worldView.ts` | Caught during the audit; the game stays at full size and retries at the next scale change. |
| 5 | Low | Safari logs "Viewport argument key "interactive-widget" not recognized" | `index.html` | The key is for Chrome on Android (keyboard behaviour); WebKit ignores it and says so. Harmless; **kept**. |
| 6 | Low (by design) | `?debug=1` gives anyone the test hooks (XP, items, teleport) on the live site | `src/main.ts`, `src/dev/debugOverlay.ts` | Single-player, saves in the player's own browser, no leaderboards, accounts or server: cheating only changes your own game. **Kept**: the live smoke test and device checks use it. |
| 7 | Info | `backdrop-filter: blur(6px)` on HUD panels re-blurs the live game picture behind each panel every frame | `src/ui/theme.css` | A known GPU cost on phones; not shown to flicker. **Kept**: at HUD opacity 0.4 (the slider's minimum) the blur is what keeps panel text readable. To check on a device (§F). |
| 8 | Info | `npm audit`: 0 production vulnerabilities; 8 moderate in dev-only tooling (the ESLint chain) | `package-lock.json` | Unchanged from 1.0. Re-check when ESLint publishes fixes. |

### Checked and found sound (no change)
- **A lost graphics context** (iOS drops it in the background or under memory pressure): three.js restores it and the game draws again. That's covered by `tests/mobile/device.spec.ts` on both phone engines, and checked again in the audit with the new offscreen scaler in use.
- **Background and foreground:**
  - Hiding the page opens the pause menu.
  - The clock and dynamic resolution ignore the long first frame back (`clampDelta`, the governor's 250 ms stall rule).
  - Audio suspends in the background when set to.
- **Listeners:** everything the game adds is removed in `dispose()`. The few page-wide ones (audio unlock, the UI click sound, service-worker updates) are added once per page. A new game, an import or a map switch reloads the page.
- **Injection:** no `innerHTML`, `eval` or `new Function` anywhere in `src`. The tile worker's messages are the game's own. Saves are checked against every part's schema (valibot) before they're loaded.
- **Refresh rate:**
  - **120 Hz (ProMotion):** frames are paced by time, not frame count. The battery saver's 30 fps cap lands on every 4th frame at 120 Hz, the menu's 10 fps on every 12th.
  - **Low Power Mode's 30 Hz:** the governor learns it as a pace it can't beat (`cap`). It now only changes an offscreen size while doing so.
- **Duplicate code and dead code:** knip and dependency-cruiser pass, with no unused files, exports or dependencies, and no layer violations.

### Mechanics
Every control and mechanic is covered by the existing suites, which pass, and which the audit ran in full:
- **920 unit and scenario tests** at 1.0 (927 now): the sim, saves and migrations, the director, combat, every system's rules.
- **256 browser tests:** boot, every menu, start, pause and resume, new game and restart, game over and the rescue ending, saves and every past build's save, keyboard, gamepad and touch, photo mode, offline, every map.

The audit added a test for **rapid and repeated presses**: every menu and mode key mashed in quick succession, and a held key. Nothing throws, and Esc always gets back to a running game. No new mechanics bug was found. What's open is your feel gates (driving, boats) and the playtests (G3–G6).

### UI and responsive
The phone layouts (iPhone 17 Pro Max included, landscape and portrait), the safe areas, iPads and Android tablets are covered by the B55 device lab and `tests/mobile/`, which pass on the Chromium and WebKit phone projects. No new layout defect was found.

## B. Fixes
1. **The flicker (issue 1; ADR 0066).**
   - **Offscreen scaling:** dynamic resolution never resizes the canvas. Below scale 1 the scene draws into an offscreen buffer and is stretched over the canvas, through the same tone mapping and colour output (`WorldView.setRenderScale`, `PostPipeline.setScale`).
   - **Deferred resizes:** canvas size changes wait for the next drawn frame and are applied just before its draw. Only a real change of size or pixel ratio touches the canvas, once however many events asked (`app/canvasSize.ts`).
   - **Debug hooks:** `__lastLight.renderScale()`; `render.canvasResizes` and `render.scaled` in the overlay.
2. **Shadow snapping (issue 2):**
   - The shadow box's centre is snapped in the light's own axes (`snapShadowCenter`), so the map moves by whole texels only.
   - Its size follows the zoom in 2 m steps instead of continuously.
3. **Import size cap (issue 3):** a save file over 16 MiB, packed or unpacked, is refused as "not a save" while it's read; decompression stops at the cap. Real saves are about 20 kB.
4. **Scaler load failure (issue 4):** caught; the game stays at full size.
5. **Tests added:**
   - `tests/mobile/display.spec.ts`: scale changes never resize or black the canvas; layout events resize only on a real change, once.
   - `tests/e2e/rapidInput.spec.ts`: key mashing.
   - Unit tests for `DeferredSize`, `snapShadowCenter` and the import cap.

Nothing was changed in gameplay, content, balance, saves (format and fixtures load as before) or the UI.

## C. Performance
- **Frames no longer wasted:** each dynamic-resolution step used to discard the frame just drawn. Each layout event reallocated the canvas, and the post-processing buffers on High, four times; it's now once, and only on a real change.
- **A scale change is now cheap:** it resizes only offscreen buffers, a fraction of the canvas, instead of the canvas and its depth buffer.
- **The stretch costs a little:** below scale 1, a frame costs one extra full-screen pass, a single texture read per pixel. The scene draws at s² of the pixels (0.36–0.81 of them), so the saving dynamic resolution exists for is kept. At scale 1 the path is exactly as before.
- **Bundle:** startup JS 256.7 of 262 kB (+0.6 kB); all JS 491.7 of 520 kB. The offscreen pipeline reuses the existing lazy post-processing chunk; no new dependency.
- **Shadows:** no cost change. Snapping is a few dot products per frame.
- **Draw counts and triangles:** unchanged, and every tier's budgets pass.

Real-device frame rates are still unmeasured: the emulators draw in software (§F).

## D. The iPhone flicker investigation
**Suspects examined, and what each showed:**

| Suspect | Finding |
|---|---|
| Canvas resizing (dynamic resolution, layout events, DPR) | **The cause.** See below. |
| The render loop and frame pacing | Paced by time. A skipped frame draws nothing and leaves the last picture up: no black. But a resize landing in a skipped frame left the canvas empty until the next drawn one, up to 100 ms behind a menu. Fixed by deferring resizes to drawn frames. |
| Refresh rate (ProMotion 120 Hz, Low Power Mode 30 Hz) | Not a cause by themselves. **Low Power Mode made the cause much worse**: Safari's 30 fps cap looks like late frames, so the governor stepped the scale down four times in ~3 s, then probed up every 3 s, each step a black frame. |
| WebGL / GPU (context loss, precision) | Context loss recovers (tested). Depth range (camera 0.5–220 m) and shadow bias are reasonable; no z-fighting found. |
| Shadows | They crawled and shimmered while walking (issue 2): a visible "shimmer", but not black frames. Fixed. |
| CSS animations, `backdrop-filter`, layout shifts | No animation runs over the canvas during play. The canvas is `position: fixed; inset: 0` and never moves. `backdrop-filter` costs GPU time but wasn't shown to flicker (issue 7). |
| Safari's toolbars, `visualViewport`, `100dvh` | They fire resize events, often with no size change. Each cost 2–4 reallocations; now 0 with no change, 1 with a change. |
| Re-renders (the UI is Preact) | The HUD is DOM over the canvas and never touches it. |
| Memory | GPU memory is flat across laps of the whole map (the soak test). |
| Touch and scroll | Gestures can't scroll or zoom the page (`touch-action`, `overscroll-behavior`), so they can't move the canvas. |
| Background interruptions | Pause on hide. The first frame back is treated as a stall. A lost context is restored. |

**The cause, demonstrated.** Small pages, each run 30–40 times and screenshotted:
- Drawing, then resizing: black on ~20% of samples in **both** Chromium and WebKit.
- Resizing, then drawing: always the picture in Chromium, but **black in WebKit** for most resizes.
- An offscreen buffer resized *every frame* and drawn onto a canvas of fixed size: **never black** in either.

**The game, before the fix, in emulated iPhone 17 Pro Max WebKit:**
- 9 dynamic-resolution steps in 20 s of play, each a canvas reallocation after the draw.
- 4 reallocations for each toolbar-style viewport change.

The phone tier runs dynamic resolution on every iPhone (they report "Apple GPU"), so this hits every iPhone. It flashes whenever the scale moves: heat, a heavy night, or Low Power Mode.

**After the fix, same setup:**
- The canvas was allocated once for the whole session.
- Toggling the render scale every 150 ms gave **0 black samples out of 40** in WebKit, and the same in Chromium on Android and desktop profiles.
- A viewport change costs one reallocation.

**Simulated, not device-verified.** WebKit in Playwright is the engine iOS Safari uses, with the iPhone 17 Pro Max's screen, pixel ratio and touch. But it runs on Linux with a software GPU, not on Apple's GPU and compositor. The mechanism is proven and the fix removes it. Whether it was the *only* thing you saw flicker needs your phone (§F).

## E. Testing results
- Typecheck, lint (0 errors; no new warnings except `app/game.ts` 10 lines over the 400-line soft limit), format, file size (0 over the hard limit), architecture rules, knip, content checks, `npm run maint`: pass.
- Unit and scenario tests: 927 pass (920 at 1.0, plus 7 new).
- Build and every size budget: pass (above).
- The new browser tests:
  - `display.spec.ts`: passes on the Android Chromium and iPhone 17 Pro Max WebKit projects.
  - `rapidInput.spec.ts`: passes on desktop Chromium.
- The full browser suite on one CPU core: 236 passed, 23 skipped, 1 failed (Firefox, which is not installed here; CI runs it).
- The live smoke test of 1.0.0 (before the fix): 10 of 10.
- **Not tested here:** physical iPhones, iPads and Android phones; Safari on macOS on Apple hardware; real GPU frame rates; Firefox, which runs only in CI.

## F. Recommendations
1. **On your iPhone 17 Pro Max** (after B61 is live):
   - Play a day and a night with Low Power Mode **on**, then off.
   - Walk around (watch shadow edges) and zoom in and out.
   - Pull Safari's toolbar in and out, and rotate.

   Any flash left? If so, a screen recording would show its timing, and `?debug=1`'s overlay shows `render.canvasResizes` (should only grow on a rotation or toolbar change) and `render.scale`.
2. **If panels feel heavy on older phones**, test the HUD without `backdrop-filter` (issue 7): it's one CSS line, but it changes how panels read at low opacity. It's your call after seeing it.
3. **Real frame rates:** `?bench=1` on your phones (G0's benchmark), so the phone tier's budgets rest on measurements, not emulation.
4. **Dev tooling:** re-run `npm audit` when ESLint ships its fixes.
5. **`app/game.ts` is 410 lines** (soft limit 400). The next change to it should move input handling (`uiInput`, complexity 17) into its own module.
