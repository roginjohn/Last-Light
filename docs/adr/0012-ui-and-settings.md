# ADR 0012: UI layer, theme tokens and settings

- **Status:** Accepted (B11, 2026-11-08)

## Context
B11 adds the HUD and quick settings (BUILD_PLAN.md §5.17, GAME_PLAN D3/D4/D5):
- a Preact overlay
- theme tokens for Dark/Light/Auto plus an opacity slider
- vitals, weapon, quickbar and damage numbers
- quick settings: blood, camera mode, FOV, zoom, shake, graphics tier and night pause
- a first-launch content warning with a parental lock
- pause, and settings that persist

The tests needed are UI unit tests, settings persisting across a reload, and keyboard focus navigation.

## Decision
1. **Preact 11 + @preact/signals on a DOM overlay** (`src/ui`), as chosen in ADR 0001. JSX is compiled by Vite's oxc transform (`jsxImportSource: preact`). The UI adds about 14 kB gzip, and the bundle stays well under its 220 kB budget.
2. **Signals stores, written by the game and read by components.**
   - **HUD store** (`ui/store.ts`): vitals, weapon, night status, feed, context prompt and the open menu.
     - Features write to it. The player writes vitals and the weapon each frame, but `hud.set()` only notifies when a shown field changes, and values are rounded to what's displayed (whole HP, whole seconds). Kills and base events push feed entries.
     - Components only read signals and never import the sim. dependency-cruiser enforces this boundary.
     - This differs slightly from "never polls the simulation": a frame hook samples the sim, but only the game side does so, and nothing re-renders unless a value changed.
   - **Settings store:** a signal of `Settings` that saves every change. `GameUi` keeps one mutable `live` settings object in step with it. Features read `settings.gore` and similar fields when they use them, so changes apply immediately without re-wiring anything.
3. **Theme tokens are CSS variables on `#ui`** (`ui/theme.css`):
   - Dark glass panels by default and a Light theme, switched with `data-theme`.
   - `--ll-alpha` controls opacity.
   - Auto means light by day and dark during a night. Until the day/night cycle (B12), "day" is free roam and dawn.
   - Orange is used only for Rook and the primary action, as the GAME_PLAN palette roles require.
4. **Menus are screens on the existing stack.**
   - Quick settings (Esc or P) pauses the game, except during a night when **night pause** is off.
   - The content warning always pauses and can't be skipped with Esc.
   - While a menu is open, game input is held back: Rook stands still, and V and the wheel do nothing.
   - The input layer ignores key and mouse events from inside `[data-ui-dialog]` (except Esc), so Tab, arrows, Space and digits reach the menu instead of the game.
5. **Keyboard navigation follows WAI-ARIA patterns:**
   - Choices are radio groups with one tab stop, where the arrow keys and Home/End move and select.
   - Toggles are `role=switch` buttons, and sliders are native range inputs.
   - Dialogs trap focus (Tab and Shift+Tab wrap), focus their first control when opened, and restore focus when closed.
6. **Settings** (`core/settings.ts`) are validated field by field on load; a malformed field falls back to its default. URL overrides are for testing.
   - Graphics applies on the next load (there's a "Reload now" button). Changing quality tier live would mean rebuilding the renderer, shadows and post-processing.
   - Camera mode, FOV and zoom apply live. V and the mouse wheel update the saved values too.
7. **Content warning and parental lock** (GAME_PLAN D3):
   - On first launch the game waits behind a dialog that explains the blood, lets the player choose Off, Low or Full, and optionally locks the choice with a 4-digit PIN.
   - While locked, the blood choice is disabled, `?gore=` can't override it, and only the PIN unlocks it.
   - The PIN is stored salted and hashed (FNV-1a). This is a deterrent for younger players, not security: clearing site data removes the lock.
8. **Damage numbers** stay a pooled DOM layer in render (B08), restyled to mockup 16: "−38", with CRITICAL under crits.

## Consequences
- Adding a HUD element means one signal plus one component. Gameplay code never touches the DOM.
- The e2e suite starts past the content warning (Playwright `storageState`). `tests/e2e/ui.spec.ts` clears it to test first launch.
- Later screens (inventory, map, dawn report) reuse the screen stack, the stores, the focus trap and the theme tokens.
- The mockup's XP on kills ("Walker down · +15 XP") waits for progression. The feed shows "Walker down" for now.
