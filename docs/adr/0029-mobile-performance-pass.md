# ADR 0029: Mobile performance pass

- **Status:** Accepted (2026-11-15)

## Context
You asked for smooth performance, responsive controls and compatibility across phones. Real phones still haven't been measured (G0 is open), so this pass fixed what can be measured here: what the game draws, how it reacts to a slow frame, how touch input reaches the screen, and how the HUD fits other phones' screens.

Measuring on an emulated iPhone 13 Pro Max (4× CPU throttle) showed:
- **The script side is light:** about 2 ms a frame. A phone will be limited by its GPU, not by the simulation.
- **A normal night used 146 draw calls on the phone tier, over its budget of 120.** The budget tests only covered a daytime scene and the 300-zombie scene.
  - Rook was drawn part by part: 17 parts, twice each with shadows.
  - Scout the same: about 19 parts, twice each.
  - Together they were about 80 of the 146.
- **Dynamic resolution measured the wrong thing.** It timed the script, but a slow GPU shows up as frames arriving late while the script stays quick. On a GPU-bound phone it would never have lowered the resolution. It also could never raise it again at 60 Hz.
- **The touch overlay re-rendered on every finger move,** which arrives more often than frames.
- **On a 640-wide Android screen the clock card ran under the top buttons** and over the vitals. The touch-target audit only checks buttons, so it passed.

## Decision
1. **Jointed models draw as one skinned mesh per kind of surface** (`render/skinnedRig.ts`, replacing `compactRig`).
   - The joint hierarchy stays, so the animation code is unchanged.
   - The part meshes stop drawing. One merged mesh takes their place; each vertex carries its part's number and colour, and the shader moves it by that part's transform, read from a small float texture written before each draw (the crowd's rigid-part skinning, per model).
   - Parts that differ in more than colour (flat or smooth shading, roughness, metalness, glow) get a mesh each. Rook is 2 meshes, 4 draws with shadows; he was 34.
   - Hiding a part or its joint hides it. Sprites and see-through parts are left alone.
   - Result on the phone tier: **day 98 → 50 draws, night with Scout 146 → 54.** Every tier gains the same.
2. **Dynamic resolution follows the time between frames** (`render/resolution.ts`):
   - **Down:** frames late for 0.75 s → one step (0.1) down, to a minimum of 0.6.
   - **Up:** frames on time for 3 s → a small step (0.05) up as a probe. If frames go late within 5 s, it steps back and doubles the wait (up to a minute), so the picture doesn't pump between two sizes.
   - **A pace it can't beat:** still late at the smallest size means resolution isn't the limit: iOS Low Power Mode shows pages at 30 frames a second, or the scene is too heavy for 60. It takes the pace it gets as the budget and climbs to the biggest size that holds it. When frames get faster, it goes back to 60.
   - The battery saver sets the target to 30.
   - Stalls (over 250 ms: a tab switch) are ignored.
3. **Render size by device** (`resolutionPlan`):
   - Phones on the mobile tier: pixel ratio up to 2, dynamic.
   - **Weak phones on Low:** pixel ratio 1 with dynamic resolution, not Low's fixed 0.75, which is a blur on a small screen.
   - **Software renderers** (CI, VMs) never scale: nothing they could drop would bring frames on time.
4. **Touch:**
   - The overlay is handed what to draw **once a frame**, and only when it changed. Input itself is still applied the moment the event arrives.
   - **Fingers lift when the page is hidden, blurred or left** (app switcher, a call, the lock screen), in case their "up" events never arrive. Rook no longer risks walking on by himself.
5. **Screens:**
   - On phones in landscape the clock card sits in the gap between the vitals and the top buttons: as wide as its text when there's room, cut short (…) when there isn't. The title always shows.
   - The touch-target audit now also runs at Android sizes (640×300, 800×304, 915×356) and with Scout's button in the top bar. It passed without changes.
6. **Keeping the game:**
   - Saves ask the browser for persistent storage, so a phone is less likely to clear them. The browser may refuse; nothing else changes.
   - A lost graphics context (phones drop it in the background) already recovers through three.js. There's now a test for it.
7. **The benchmark reports the render scale,** any pace cap and tiles built on the main thread, since with dynamic resolution the frame rate alone doesn't tell.

## Consequences
- **Not measured on a real phone.** The emulators render in software, so frame rates here mean nothing. The draw-call numbers and the logic are real; what they buy on an iPhone is for G0 (`?bench=1`) to show.
- **Input delay is unchanged:** the simulation ticks 20 times a second and the picture interpolates between ticks, so a stick move shows 50–100 ms later on every platform. If G1 says movement feels late, predicting Rook's own movement is the fix, and it's a simulation change, not a touch one.
- Low Power Mode costs about half a minute of lower resolution once, while the cap is found.
- The clock card is no longer centred on the screen on phones: it's centred in its gap, a few pixels to the left with five top buttons.
- New jointed models (survivors, B40) should go through `skinRig`. A model that adds meshes after it's skinned needs skinning again.
- Not done: a fullscreen button for Android Chrome (the installed app is already fullscreen), and haptics (iOS Safari has no vibration).
