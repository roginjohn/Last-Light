# ADR 0037: Map screen, fog of war and the minimap (B32)

- **Status:** Accepted (B32, 2026-11-30)

## Context
B31 made Pinewood Hollow 12 × 12 tiles (576 m), and the play camera sees less than one of them, so you couldn't tell where you were. The plan for B32 (BUILD_PLAN §6):
- a diorama-style map screen built from map data (mockups 05 and 32);
- fog of war, markers, tracking on the map, an objectives panel and a minimap;
- a test that fog reveals persist in saves.

It's done when you can navigate by the map. MOBILE_PLAN puts the map in the menu's tab bar (Backpack · Crafting · Map · Skills · Journal, mockup 41), with pinch and pan, a pin card on the right, and zoom, recentre and layer buttons at the bottom-left.

## Decision
1. **Fog of war is a sim module** (`sim/explore`), so it's saved like everything else:
   - It holds one bit per tile. Home's tile and its eight neighbours are known from the start.
   - Every half second, tiles within 16 m of Rook are revealed, and each reveal emits `map/revealed`.
   - The save stores the seen tiles as a string of 0s and 1s, row by row, plus the waypoint. A map that later grows keeps the cells it shares.
2. **The waypoint is the "track on the map":**
   - It's one mark, set or cleared with the `map/waypoint` command (from a pin's card or any spot), and it's saved.
   - The minimap shows it and how far it is ("Waypoint 90 m E"). When it's out of the minimap's range, an arrow on the rim points at it.
   - There's one waypoint, not a list: GAME_PLAN's objectives are few and the map names them. Tracking an item to where it's found (B18's Track) stays a HUD card.
3. **The map is a flat, north-up canvas drawing** (`ui/map/draw.ts`), mockup 41's look rather than a 3D diorama:
   - Tiles are coloured by kit, with water, roads and pins. Unseen tiles are paper-grey with a "?" and hide whatever is under them; home always shows.
   - A 3D diorama of 144 tiles would cost a second renderer, and a flat map reads better on a phone. Mockup 32's floating diorama stays a menu backdrop idea for the polish milestone.
   - The same drawing code serves the Map tab and the minimap. The minimap turns with the camera, so its up is the screen's up.
4. **The Map tab** (`ui/map/MapPanel.tsx`) sits in the menu's tab bar:
   - M or the HUD's Map button (desktop) opens the menu on it. On phones, the clock (mockup 37) and the minimap do: the phone's top strip has no room for a fourth button. M also closes it: M is the one key besides Esc that reaches the game from inside a menu, except while typing.
   - **On the map:** drag pans; the wheel or a pinch zooms about the pointer; tapping a pin opens its card. The hit radius is 22 px for touch and 14 px for a mouse.
   - **Tapping a spot** opens a card with the place name if seen, otherwise "Unexplored".
   - **The card** gives distance and direction from Rook and one action: Set or Clear waypoint.
   - **Layer toggles:** Masts, Places, and Scout & drops.
   - **The objectives card** (mockup 05) shows tiles explored, relay masts found of 5, and the waypoint, with a hint.
   - Phones get the same tab: canvas with `touch-action: none`, 44 pt buttons, and a compact objectives card. The minimap is left out on phones under 340 pt tall, where the action arc needs the right side.
5. **Pins:**
   - home;
   - the B31 landmarks (masts, the water tower, the gas-stop sign);
   - one pin per tile of the named places (town centre, gas stop, clinic, farm, quarry, campground, substations);
   - live pins: Scout, and a supply drop until it's opened.
   - Pins on unseen tiles stay hidden, so the masts are found by exploring.
6. **Startup weight:**
   - The map's shapes (`features/views/mapView.ts`), the Map tab, the minimap and their text (`strings/enMap.ts`) all load after startup.
   - Startup carries only the sim module, the feature's frame update (5 times a second, publishing only when something changed) and the store fields.
   - Only the map and the minimap read the fast-changing map signal. Buttons and tabs read a separate `hasMap` flag, so the HUD and the menu don't re-render with every step. The minimap draws only the tiles near Rook.

## Consequences
- **Startup JS is 249.0 of 250 kB.** The next startup addition needs a lever. ADR 0028 names one: touch controls only on touch devices. The other option is a higher budget.
- **Masts are only counted as found.** Restoring them is the campaign's work (B45, GAME_PLAN §15). The objectives card says so.
- **Threat markers and notes** (mockup 41's other layers) wait for the systems that make them, such as stealth threat memory and a journal.
- Saves from before B32 load with only home's 3×3 seen. Nothing else changes.
