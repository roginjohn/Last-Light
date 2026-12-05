# ADR 0061: Accessibility and input (B56)

- **Status:** Accepted (B56, 2026-12-05).

## Context
B56 (BUILD_PLAN §6) asks for:
- rebinding;
- gamepad;
- colour-blind cues;
- text scale;
- reduced motion and flashing;
- subtitles;
- focus navigation everywhere.

It should deliver an accessibility menu, with axe checks on the menus and a gamepad-only e2e. It's done when the accessibility list in GAME_PLAN §18 is complete:
- **controls:** rebinding, gamepad, touch (landscape), quick-fish;
- **visuals:** colour-blind-safe cues (shape, icon and colour), text scaling;
- **motion and sound:** reduced motion and flashing, subtitles for audio cues.

What we already had:
- touch controls in landscape (M1, M2);
- quick-fish (B27);
- the screen shake slider;
- bindings as data (`platform/input.ts`, "so rebinding and gamepad plug in without touching gameplay");
- focus traps in the pause menu, inventory, dawn report and content warning.

Startup had 8 kB of headroom (253.9 of 262 kB), so anything big had to load lazily.

## Decision
1. **The Accessibility page** (Pause → Accessibility; `ui/menus/AccessSettings.tsx`). Every change applies at once and is saved with the settings.
   - **Text size:** 100, 115, 130 or 150%. The UI layer is scaled with CSS `zoom` (`#ui { zoom: var(--ll-scale) }`).
     - One property grows every menu and the HUD together, and layout reflows (unlike `transform: scale`). Checked in Chromium and WebKit: the fixed, full-screen UI root still covers the viewport.
     - The touch controls undo the zoom, so their sizes stay as set on the Touch page.
   - **Reduce motion:** Auto (follows the device's "reduce motion"), On or Off.
     - Reduced motion turns screen shake off and sets `#ui[data-motion=reduced]`, which stops CSS animations and transitions.
     - The screen shake slider moved here from Quick settings.
   - **Reduce flashing:**
     - Lightning, muzzle flashes and blasts are drawn at a fifth of their brightness. `render/comfort.ts` holds the scale, and the hazards, arsenal and tides features read it each frame.
     - Nothing on the HUD blinks more than once (`#ui[data-flashing=reduced]`).
   - **Colour-blind cues:** Standard, Red-green or Blue-yellow.
     - The palette changes the CSS good/bad/health colours and the build ghost's colours (`comfort.good` / `comfort.bad`). Red-green uses blue and orange; blue-yellow uses teal and pink.
     - **Colour is never the only cue.**
       - The build status names the reason and shows a tick or a cross.
       - A ghost that can't be placed is drawn as a wireframe.
       - Meters and bars carry text or a position (the fishing sweet spot is a band with labels), and the threat markers are shapes (? and !).
   - **Subtitles for sounds** (below).
2. **Rebinding** (Pause → Controls, hidden on phones; `ui/menus/ControlsSettings.tsx`, `platform/bindings.ts`).
   - A table of actions with a keyboard button and a gamepad button each. Press one, then the new key or pad button; Esc cancels.
   - Keys and pad buttons rebind separately:
     - a new key replaces that action's keys, and its mouse buttons stay;
     - a new pad button replaces only its pad buttons.
   - A code moved to a new action leaves the action that had it, and the status line says so ("Dodge: E (taken from Interact, which is now unbound)").
   - The player's changes are stored in `settings.keyBindings` (validated on load: string arrays, at most 8 codes of under 32 characters each).
   - "Reset to defaults" clears them. Pause is fixed (Esc and the pad's Menu button), so the menu can always be reached.
   - **Prompts follow the bindings.** The HUD's prompts are written with the default key ("E"). `hud.keyLabels` maps each default label to what's bound now, for the device in use, so a prompt says "F" after a rebind, or "A" on a gamepad. This happens at render time, so none of the ~90 prompt sites changed. `app/rebinding.ts` keeps the bindings and labels in step and loads `bindings.ts` only when needed.
3. **Gamepad** (`platform/gamepad.ts`, its own lazy chunk, loaded on the first `gamepadconnected`).
   - Pad buttons are bindings like keys (`Pad<n>`, the standard mapping):
     - A interact, B dodge, X swap, Y build;
     - LB scout, RB flashlight, LT crouch, RT attack;
     - View inventory, Menu pause;
     - L3 sprint, R3 bell;
     - the d-pad the quickbar.

     So they rebind on the same page.
   - **Play:** the left stick moves (analogue, as the touch stick does, so it also drives and rows). The right stick turns the camera (snapping when let go, as a right-drag does) and zooms when pushed up or down. Aim follows the stick with the touch aim assist.
   - **Polled every animation frame, before the frame pacer,** so a quick tap is never missed behind a 10 fps paused menu (ADR 0060).
   - **Menus:**
     - the d-pad or left stick moves focus through the top dialog's controls (up/down);
     - left/right steps a slider or a choice;
     - A chooses, B goes back;
     - LB/RB switch the pause menu's pages or a dialog's tabs;
     - View and Menu still reach the game, so they close what they opened.
   - **Build mode:**
     - the left stick walks the ghost from in front of Rook, and Rook stands still;
     - A or RT places, RB rotates, X demolishes, LB upgrades, L3 held chains;
     - the d-pad picks the piece (left/right) and the tab (up/down).
   - **Rebinding by pad:** while the Controls page waits for a pad button, the press goes to it as a `ll-pad-press` window event, not to the game.
4. **Subtitles for sounds** (`features/captions.ts`, inside the audio chunk; strings in `ui/strings/enCaptions.ts`).
   - **What gets a caption:** sounds worth knowing about:
     - zombies groaning, snarling (it saw you) and attacking, and the Brute's roar;
     - walls pounded and breaking;
     - the bell, the tripwire alarm, traps snapping;
     - a supply crate landing, radio static;
     - Scout barking, growling and whining;
     - gunshots, silenced shots and explosions;
     - a fish biting.

     Footsteps, swings and clicks aren't captioned.
   - Events name their own caption where the sound is borrowed: a gunshot plays the wall-break sound but is captioned "Gunshot".
   - **How they show:** a line at the bottom of the screen, with ◀ or ▶ when the sound is to the left or right ("on your left" for screen readers).
     - The side comes from the same placement as the audio pan (`AudioEngine.locate`).
     - Sounds too far away to hear aren't captioned.
     - The same line again refreshes instead of stacking; at most three show; each stays 3 s of game time.
   - **Captions work with the sound muted or not yet started,** since they don't depend on the audio playing.
5. **Focus navigation everywhere:**
   - the run's ending now traps focus and starts on its main button;
   - the pad's menu navigation includes alert dialogs (the content warning);
   - build mode's pieces are reachable by pad (above) as well as by mouse and keyboard.
6. **Axe on the menus** (`tests/e2e/axe.spec.ts`, `@axe-core/playwright`): WCAG 2.1 A and AA over the UI layer on:
   - the HUD;
   - every pause-menu page and the new-game setup;
   - every inventory tab;
   - the dawn report;
   - the content warning.

   The fixes it found:
   - quickbar, gear slot and perk buttons had labels that didn't match their visible text. They're now named by what they show, plus hidden text for the state.
   - progress bars without names (challenges, crafting, the hold prompt, the fishing reel) now have names.

## Consequences
- **GAME_PLAN §18's list is complete:**
  - controls: rebinding, gamepad, touch in landscape, quick-fish;
  - visuals: colour-blind cues with shapes and icons, text scaling;
  - motion and sound: reduced motion and flashing, subtitles.
- **Tests:**
  - **the gamepad-only e2e** (a fake pad in the page) walks, turns, opens the pause menu, moves through it, switches pages, changes a setting, rebinds a button, goes back, and opens and leaves the inventory;
  - **the accessibility e2e** scales the text, sets reduced motion and colour-blind cues, captions a real crate landing, and checks it all survives a reload;
  - unit tests cover the bindings, the pad reader, captions, comfort, settings validation and both pages.
- **Budget:** startup 255.3 of 262 kB (+1.4 kB: settings, the theme hooks, the captions line, prompt labels). The gamepad, the bindings helper and the captions logic are lazy.
- **Not done here:**
  - **remapping touch controls** (they have size, side and opacity on the Touch page);
  - **a screen-reader pass of the 3D world:** the HUD and menus are labelled, but what's on screen isn't narrated;
  - **voice:** there are no voiced lines, so subtitles cover sound cues only;
  - **real controllers:** tested with a standard-mapping fake pad. Xbox and PlayStation pads in Chrome and Safari report the standard mapping; others fall back to the first pad's raw layout.
