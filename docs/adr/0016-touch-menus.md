# ADR 0016: Menus by touch

- **Status:** Accepted (M2, 2026-11-09)

## Context
M1 made play work by touch. M2 makes every existing screen work by touch on an iPhone in landscape (and in portrait for menus): the pause menu and settings, the inventory and the first-launch content warning (MOBILE_PLAN §5, mockups 38 and 42). Phones have no Esc, no hover, no right-click and no mouse drag, and the screen is 327–393 pt tall.

## Decision
1. **One pause menu on both platforms.**
   - A rail with Resume, Settings, Touch controls and Help sits beside a sheet that shows the chosen page.
   - Esc or the HUD's pause button opens it. Resume, the sheet's 44 pt Close button or Esc closes it.
   - Settings is the B11 quick settings, plus camera turn and battery saver.
   - The Touch controls page shows when touch is in use or the layout is a phone or tablet: button size, handedness, control opacity, aim assist, sprint lock.
   - Help lists the controls, the ones for the input in use first.
   - The settings store and saved values are the same as before.
2. **The inventory has a phone layout** (`phone` from the size class):
   - a segmented switch (Equipped · Backpack · Stash) instead of three columns, 62 pt cells, and an action panel beside it
   - **tap, then act:** a tap selects; a tap on an empty slot moves the selected item there; the panel's buttons wield or wear, send across, split a stack in half and bind keys 1–5
   - **long press to drag** (300 ms): a finger that moves sooner scrolls the grid instead
   - right-click and double-click are ignored on phones (some browsers report a long press as a right-click)
   - Split is also on desktop. It's the existing `move` command with a count; the sim is unchanged.
3. **Scrolling belongs to panels.**
   - Panels scroll with `touch-action: pan-y` and `overscroll-behavior: contain`. The page never scrolls.
   - A finger dragging an item cancels the scroll it would cause.
   - Inventory slots now allow vertical panning (they blocked it in B13), so a swipe that starts on an item still scrolls.
   - Dialog backdrops are marked as UI, so a touch on them never reaches the game.
4. **Touch sizes in the shared controls:**
   - buttons, choices and switch hit areas are at least 44 pt (switches keep their 52 × 28 drawing inside a 44 pt button)
   - sliders have a 44 pt track area and a 28 pt thumb
   - the content warning's lock checkbox became a switch; its PIN field uses the numeric keypad
5. **Portrait:**
   - Play stays paused behind the rotate card. The Bag and Pause buttons stay above it, because menus work upright.
   - On phones the HUD is hidden while a menu fills the screen (`data-menu` on the UI root).
6. **The Add to Home Screen tip** shows once, at the top of the pause menu, in Safari on an iPhone not already opened from the home screen (`Layout.canAddToHome`). Help repeats it.
7. **Testing:**
   - The hit-target audit only checks the open modal dialog, and scrolls every scrolling panel, so every control is checked where it shows. It runs on every pause page and every inventory segment at three iPhone sizes, on the content warning in both orientations, and on menus after rotation.
   - Mobile visual goldens cover the HUD, pause menu, inventory and rotate card at 852×393 and 750×342 (Chromium; the 3D scene is hidden).
   - The perf budget specs also run the mobile tier.

## Consequences
- New screens follow the same patterns: rail or tabs, 44 pt targets, tap-then-act, long-press drag, panels that scroll.
- The rail can grow (Character arrives in B20) without changing the sheet.
- The UI goldens depend on the system font. If CI renders differently, the baselines are refreshed from CI's own images, as in B11.
