# ADR 0015: Mobile foundations

- **Status:** Accepted (M1, 2026-11-08)

## Context
The approved mobile plan (`docs/MOBILE_PLAN.md`, mockups 36–43) makes the game playable on iPhones 13–17 in Safari (iOS 17+) from the same codebase as desktop. M1 lays the foundations:
- the device profile (size class, orientation, safe areas)
- touch input feeding the same actions as the keyboard
- a mobile graphics tier with dynamic resolution
- a compact phone HUD with touch controls

The menus' phone layouts come in M2. From M1 on, every batch must pass on desktop and on mobile.

## Decision
1. **One input model.** Touch, keyboard and mouse all write into the same `InputState` (`platform/input.ts`).
   - Touch adds virtual held actions, one-shot taps, an analog move axis, gesture turn and pinch, an aim override and an input `mode` (`keyboard` or `touch`).
   - `app/controls.ts` (`GameControls`) turns it into one `FrameInput` per frame, so the sim and features never know which device was used.
2. **A finger's role is decided where it lands** (`platform/touch`) and kept until it lifts:
   - on a `[data-touch-action]` element it presses that action
   - elsewhere on the stick side (42% of the width) it drives a floating stick: it appears where the thumb lands, and pushing past the rim sprints, with sprint lock after 0.6 s
   - elsewhere on the other side it turns the camera; two fingers there pinch to zoom and twist to turn
   - Attack, Interact and Sprint are held while pressed; the rest are taps.
   - Holding Attack keeps swinging. Dragging it aims the swing by hand.
   - The UI draws the controls (`ui/touch/TouchOverlay.tsx`) as plain elements with `data-touch-action`. Desktop's action buttons use the same attribute, so a mouse can click them.
3. **Aim assist** (`app/aim.ts`, on by default for touch) picks the nearest living target in a 140° cone in front of Rook within weapon reach. It only reads the sim, so the sim stays deterministic.
4. **The camera turns on both platforms:** Q/R step 45°, right-drag on desktop, a thumb drag on touch. It snaps to the nearest 45° when the turn ends (the `cameraTurn` setting can make it free). Movement is mapped through the camera yaw.
5. **Size classes** (`platform/device.ts`):
   - phone-landscape, phone-portrait, tablet, desktop, from the short side (≤ 500 px with a coarse pointer = phone)
   - `?device=` forces one
   - The safe areas are measured from `env(safe-area-inset-*)` and follow Safari's toolbars and rotation.
   - The UI gets `data-size` and `data-input` attributes and `--safe-*` variables, so the layout is CSS.
   - **Gameplay on phones is landscape only.** Portrait shows a rotate card and pauses the game.
   - A phone or tablet starts in touch mode. A key press or mouse click switches to keyboard mode, and a touch switches back.
6. **A `mobile` quality tier**, picked for Apple GPUs and capable Android phones (others get Low):
   - pixel ratio capped at 2, no AA, 1024 shadows, no crowd shadows, 30% grass, no AO
   - `ResolutionGovernor` (`render/resolution.ts`) scales the pixel ratio between 0.6 and 1 to hold the frame budget (since ADR 0029 it follows the time between frames, not script time)
   - budgets: 120 draw calls, 250k triangles
   - An optional battery saver caps the game at 30 fps.
7. **The page behaves like an app.**
   - `100dvh`, no page zoom, scroll, selection or callouts over the game; menus still scroll
   - a web app manifest (landscape, fullscreen) and an Apple touch icon for Add to Home Screen
8. **Tests on both platforms.**
   - Playwright projects `mobile-chromium` (iPhone 13 Pro Max landscape, real multi-touch through the DevTools protocol) and `mobile-webkit` (iPhone 17 Pro Max landscape, Safari's engine, single taps) run `tests/mobile/`.
   - A hit-target audit checks every HUD control at 712×327, 750×342 and 838×390: at least 44 pt, on screen, uncovered, and no overlaps.

## Consequences
- New features add touch by giving their buttons `data-touch-action`; no device-specific game code.
- The emulators can't measure real iPhone performance. The mobile tier is checked on the user's devices (G0, the PR checklist).
- Weapon swapping became a sim command (`inventory/op` `cycle`), which also gives desktop an X key.
