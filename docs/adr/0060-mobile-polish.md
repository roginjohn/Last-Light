# ADR 0060: Mobile polish (B55)

- **Status:** Accepted (B55, 2026-12-05).

## Context
B55 (BUILD_PLAN §6) asks for:
- real-device performance tuning across iPhone 13–17;
- iPad layout polish;
- an Android Chrome check;
- battery profiling;
- an optional offline-ready app.

It should deliver mockups 12 and 36–43 at full fidelity, and pass the full mobile suite plus a device-lab pass. It's done when a full campaign is playable on your iPhones at the agreed frame rates: 60 fps exploring, at least 30 fps in the worst horde, and 30 fps in battery saver.

What we already had:
- the frame pacer (`app/framePacer.ts`) with battery saver at 30 fps;
- the dynamic-resolution governor and the weak-phone tier (ADR 0029);
- size classes, safe areas and the touch layer (M1, M2);
- the hit-target audit (`tests/support/mobile.ts`);
- a web manifest (installable to the home screen) but nothing that works offline.

The container here has no phones. Real-device tuning and the frame-rate gate need the device-lab pass (the handoff in the PR). This batch does everything that emulation and measurement can do here.

## Decision
1. **A paused world draws at 10 fps** (`app/game.ts`, `IDLE_FPS`).
   - When a screen pauses the sim (pause menu, inventory, dawn report…) and photo mode isn't open, the pacer caps the frame rate at 10. The game time still adds up, as with battery saver, so nothing skips.
   - The dynamic-resolution governor skips idle frames, so a paused menu can't lower the resolution.
   - Photo mode keeps the full frame rate, because its camera moves.
   - At night with Night pause off the sim isn't paused, so the world keeps its full rate behind the menu.
   - `tests/e2e/battery.spec.ts` measures the paused rate in the page: 8 fps in headless Chromium here (the cap holds). Where the game runs faster than 20 fps unpaused, it also checks that resuming brings back well over the paused rate. This container renders WebGL in software (about 6 fps unpaused), so only the cap can be checked here.
2. **An offline-ready app: a service worker** (`platform/offline/`).
   - The build plugin (`tools/build/swPlugin.ts`) lists every file in `dist` except source maps, `_headers` and the worker itself. That's 215 files, about 5.7 MB with the sounds. Each file gets a hash of its bytes, and the version is a hash of the list. The plugin then builds `dist/sw.js` from `platform/offline/sw.ts` (an IIFE, 4.4 kB brotli, with its own size budget of 8 kB).
   - **Install:**
     - caches the whole list under `ll-<version>`;
     - a missing core file fails the install, so the old version stays;
     - a missing sound doesn't fail it (sounds are optional, fetched later);
     - an update copies files whose hash didn't change from the older cache, so it downloads only what changed.
   - **Activate:** keeps this version and the newest previous `ll-` cache (a page still open on it keeps working), then takes the open pages.
   - **Fetch:**
     - pages go to the network first, falling back to the cached `index.html` when offline or after 4 s with no answer, so a new deploy is picked up when online;
     - same-origin files come from the cache first, and a miss goes to the network and is kept;
     - other sites, POSTs, range requests and `sw.js` are left alone.
   - Matches ignore `Vary`. Without that, Cloudflare's `Vary` headers on modules stopped offline module loads from matching.
   - **Registration:**
     - happens in a production build only, after the game is ready, so it never competes with startup;
     - `?nosw` removes it (a way out if a bad worker ever ships);
     - `public/_headers` is unchanged.
   - The Playwright config blocks workers for every spec except `tests/e2e/offline.spec.ts`, so the rest test the network as before.
3. **Tablets: the desktop layout by touch, without the long column.**
   - Between 944 and 1000 px wide (iPad Mini, iPad gen 11 and iPad Pro 11 in landscape, the Galaxy Z Fold 7), the inventory used to stack its three columns.
   - It now has two columns:
     - the gear and the details card on the left (the card sticky);
     - the backpack on the right;
     - the tabs wrap to their own scrolling row.
   - Targets that were 40 px are now 44: the Journal's list, its challenge tabs, its look buttons, the inventory's bind keys, and the photo chips and selects on tablets.
4. **Phones: the Journal scrolls.**
   - On a 712×327 phone (iPhone 13 mini in landscape), the B53 Journal's last sets and the challenge tabs were cut off.
   - The phone Journal is now its own scroller: `pan-y`, contained overscroll, and rows that keep their height.
5. **Mockup 37 fidelity:**
   - by touch, the HUD prompt shows a hand where the key letter was;
   - the context button names its target ("crate", "Relay mast 2") under the verb, not "Hold".
6. **A device lab in emulation** (`tests/mobile/devices.spec.ts`):
   - iPads on WebKit (Mini, gen 11, Pro 11);
   - Android tablets (Galaxy Tab S9, Z Fold 7) and Android phones (Pixel 10 Pro XL, Galaxy S24, Galaxy A55) on Chromium.
   - Each device uses its own viewport, pixel ratio and user agent.
   - Each passes the hit-target audit on: the HUD; every pause-menu page; the inventory with an item picked; and the Journal.
   - Tablets also check that the backpack sits beside the gear.
   - The smallest iPhone reaches its Journal's last set and the Weekly tab.
   - The audit helper now counts the modal root as a scroller, so a modal that scrolls doesn't fail it.

## Consequences
- **Battery:** on a phone drawing 60 fps, time in menus now costs about a sixth of the frames it did. Phones spend a lot of time paused (inventory, crafting, the map, the dawn report), so this is the biggest battery lever we could test here. Real battery drain per hour still needs a phone (handoff).
- **Offline play:**
  - after one visit online, the game starts and plays with no network, menus (lazy chunks) included;
  - installed to the home screen it is a real offline app;
  - the first visit downloads about 5.7 MB in the background after the game is ready (sounds included);
  - each later deploy downloads only the changed files.
- **WebKit offline is checked by hand.** Playwright's `setOffline` makes a WebKit reload fail with an "internal error" whenever a service worker is involved. That's a Playwright limitation, not the worker. So the offline e2e runs in Chromium. In WebKit it was checked by stopping the server instead: the game reloaded from the 215 cached files and played.
- **Not tested here:**
  - safe-area insets (the notch and home bar), which emulation can't produce;
  - real frame rates, thermal throttling and battery drain;
  - Android Chrome on a real phone.

  They are the device-lab pass, with you.
- Startup grows by the registration (about 0.2 kB): 253.9 of 262 kB. The worker is its own file, outside startup.
