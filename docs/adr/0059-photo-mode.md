# ADR 0059: Photo mode (B54)

- **Status:** Accepted (B54, 2026-12-04).

## Context
B54 (BUILD_PLAN §6) asks for:
- shareable moments: a free camera, filters, the time of day, poses, a hidden HUD, a frame and logo;
- a PNG capture;
- mockup 21's screen.

Tests: capture works in every supported browser. Done when shots save correctly.

What we already had:
- the camera rig (pitch, yaw, distance, `snapTo`);
- the post pipeline: GTAO on High only, then the output pass;
- the lighting by hour (`lightAtHour`);
- Rook's clips (`sampleClip`, `applyPose`);
- the screen stack (pause screens stop the sim).

Startup is close to its budget (253 of 262 kB), so photo mode can't sit in startup.

## Decision
1. **Opening and closing** (`app/photoGate.ts`, startup, small).
   - P opens photo mode. It also opens from the pause menu's **Photo mode** button, which is how phones get in. P no longer pauses; Esc still does.
   - It refuses while a menu or build mode is open. Quick settings is closed first, so the pause menu's button works.
   - The engine is a lazy chunk (`app/photo/photoMode.ts`, about 4 kB brotli), loaded on first use. The panel (`ui/photo`) is lazy too.
   - The photo screen pauses the world under the pause menu's rule. At night with Night pause off, the world keeps running and the bar says so ("live").
   - P, Esc, ✕ or anything that takes the menu away closes it. `ScreenStack.remove` takes the screen out wherever it is, so a dawn report on top survives.
2. **The camera.**
   - **Not free:** the camera orbits Rook. Drag orbits and tilts; Q/R turn; the wheel, ± or a pinch zoom.
   - **Free:** WASD or a drag pans the focus. It can roam up to 40 m from Rook (`PHOTO.roam`), so the streamed tiles around it stay loaded. The world streams around the photo focus.
   - Zoom runs from 60 to 5 m, wider and closer than play allows; tilt runs from 15° to 85°.
   - Leaving puts back the rig's pitch, yaw and distance.
3. **The picture.** Photo mode renders through its own pipeline (`WorldView.override`):
   - the usual chain (GTAO only where the preset has it), with 4× MSAA;
   - then two tilt-shift passes (a 9-tap gaussian in x and in y) for the depth of field: a sharp band at Rook's height on screen (or at the focus), and blur growing away from it. It's a screen-space blur, not a depth one, because a depth buffer would break the crowds' skinning shaders (as GTAO found);
   - then the grade pass for the looks. `render/photo/looks.ts` holds the looks as data: none, film, mono, warm, cold, night vision (a green phosphor with scan lines). Each look sets a tint, saturation, contrast, lift, vignette and grain.
   - The pixel ratio goes to at least 2 (as the device allows) and the dynamic-resolution governor steps aside.
4. **Time of day.** `SceneLighting.hold` overrides the clock's hour for the light only. The sim's clock doesn't move. Leaving drops the hold and puts the light back.
5. **Poses and hiding.**
   - Character roots carry `userData.character` (rook, scout, crowd, survivor, trader).
   - **Hide HUD and characters** hides them for the render only and puts them back after, so nothing in the sim notices.
   - **A pose** samples one of Rook's clips at a moment that reads well as a still: stand, run, crouch, swing, pry, hammer or roll. It's applied after the bridge's sync, every frame, and the game's pose returns on leaving.
6. **Frame, logo and capture.**
   - `render/photo/frame.ts` draws a dark border and "LAST LIGHT" with the day and the place, bottom right, sized from the short side. The same drawing shows over the live view (a 2D overlay canvas) and goes into the PNG, so the preview is the shot.
   - **Enter** or the shutter captures right after a render: the WebGL canvas is drawn into a 2D canvas, the frame is drawn on, then `toBlob('image/png')` and a download through `<a download>`. No `preserveDrawingBuffer` is needed.
   - The file is `last-light-<map>-day-<n>-<yyyy-mm-dd>-<hhmmss>.png`. The status line names it, or says the browser refused.
7. **The panel** (mockup 21, `ui/photo/PhotoPanel.tsx`).
   - The top bar: paused or live, P to exit, ✕.
   - The left panel: Camera (Free camera, Zoom, Tilt, Depth of field), Look chips, Time of day, Hide HUD and characters, Rook pose, Frame and logo, and a hint.
   - The bottom bar: grid (G), the shutter, and "Enter capture · saves PNG".
   - It isn't a dialog, so P, G, Enter and WASD reach the camera while a control has focus. Only a slider's or chip row's own keys (arrows, Home/End, PageUp/PageDown, Space) stay with it.
   - The HUD, the touch controls and the build pill are hidden while it's open.
   - On phones: a narrower panel, 44 px chips and no key hints.

## Consequences
- **Free on startup:** startup grows by the gate and the strings (about 0.9 kB). The engine and panel load on first use.
- **Depth of field is a look, not optics.** The tilt-shift blur reads well from the game's high camera but doesn't follow depth. A depth-aware blur would need a depth pass that the crowds' shaders can share.
- **Paused, not frozen.** At night with Night pause off, the world runs behind photo mode, as in the pause menu. Hiding characters still works then.
- **Capture is a download** (a canvas `toBlob` and `<a download>`, both long standard). The e2e tests save and check a PNG in Chromium (desktop and phone) and WebKit (phone, plus one desktop Safari run). Firefox isn't installed where the tests run here, and GitHub CI (whose matrix has it) can't run, so Firefox is unchecked until CI is back or someone checks it by hand. iOS Safari puts the file in Files. There's no share sheet yet; the Web Share API could add one later.
- **Budgets after B54:**
  - startup 253.9 of 262 kB;
  - all JS 479.4 of 520 kB;
  - the largest lazy chunk 8.7 of 12 kB (photo mode's engine is 4.0).
