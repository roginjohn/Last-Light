# Last Light: Mobile Compatibility and Responsive Design Plan

> **Status: ✅ approved 2026-11-08** with all eight recommendations (§9). The decisions are folded into `GAME_PLAN.md` (D5, §18, §21, §22) and `BUILD_PLAN.md` (§5.13, §5.17, §5.18, M1/M2 in §6, B55, §7.4, §8.1). Implementation starts with **M1**.
>
> **Your test devices:** iPhone 13 Pro Max (A15, 428 × 926 pt) and iPhone 17 Pro Max (A19 Pro, 440 × 956 pt). The first is the performance floor; the second is the largest screen.
>
> **Mockups:** `docs/mockups/png/36`–`43`, plus captures of today's build on an iPhone in `docs/mockups/png/audit/`.
> **Written:** 2026-11-08, after B13 (items and inventory) was merged.

---

## 0. Summary

**One game, one codebase, two layouts.** The game simulation, content, saves and progression stay exactly as they are. Mobile support is added in three layers, and every new screen is built on them from then on:

1. **Device profile.** The game detects what it's running on: touch or mouse, screen size class, orientation and safe areas. This picks the layout and the controls; it never decides gameplay.
2. **Touch input adapter.** Touch produces the same `FrameInput` the keyboard and mouse produce today, so the sim can't tell the difference. That covers the floating stick, the action buttons, camera gestures and aim assist.
3. **Responsive UI kit.** One set of Preact components with size-class layouts. Desktop keeps today's layout; phones get the compact HUD and touch-first menus.

**The decision I'd most like you to confirm.** The approved plan already says "Mobile: **landscape only** for gameplay, with a 'rotate your phone' card in portrait" (BUILD_PLAN §5.13, mockup 12). I recommend keeping that: menus work in both orientations, and gameplay is landscape. Section 9 has the other open decisions.

**When.** The current plan does mobile in B55, near the end. I propose two mobile batches **now**, between B13 and B14 (named **M1** and **M2** below). After that, every batch must pass desktop *and* mobile checks before it counts as done. Every new system is cheaper to build mobile-ready from the start than to retrofit later. Today that's about 13 batches of UI to adapt; by B55 it would be about 50.

---

## 1. Review of the repository today (after B13)

### 1.1 Folder structure and size

| Folder | Files | Lines | What it holds |
|---|---|---|---|
| `src/app/` | 5 | 632 | `Game` (loop, input → sim, render), `GameUi` (menus as screens, live settings), `SimDriver`, `ScreenStack`, `FeatureModule` |
| `src/core/` | 10 | 423 | Fixed step, RNG, events, commands, flags, **settings** (localStorage + URL), math, noise |
| `src/content/` | 4 (+JSON) | 621 | valibot schemas, validation, registries; items, weapons, zombies, loot, spawns, bases, nights, balance |
| `src/platform/` | 3 | 214 | **`input.ts`** (actions and bindings; keyboard, mouse and wheel only), **`device.ts`** (tier hints), capabilities |
| `src/assets/` | 13 | 1,521 | Procedural models and animation clips |
| `src/sim/` | 19 | 3,006 | ECS sim: player, combat, AI (behaviour trees, nav, flow fields), zombies, base, night director, clock, inventory |
| `src/render/` | 29 | 2,933 | Renderer, quality tiers, camera rig, lighting (with the B12 time-of-day blend), post, batching, crowd instancing, animation, VFX |
| `src/ui/` | 12 | 1,413 | Preact HUD, quick settings, content warning and parental lock, inventory screen, theme tokens, strings |
| `src/features/` | 7 | 344 | Feature modules: player, zombies, combat effects, clock, night, inventory |
| `src/dev/` | 4 | 369 | Debug overlay, look-dev, benchmark, animation viewer |
| `tests/` | 58 test files | – | 253 unit/scenario tests, 29 Playwright tests (e2e, perf, visual); Chromium only |

### 1.2 What's done

| Batch | Feature | Mobile relevance |
|---|---|---|
| B01–B03 | Scaffold, engine core, mockup-16 look | `viewport-fit=cover` meta tag already in place |
| B04 | Content and data layer | none |
| B05, B07 | Instanced crowds, animation | GPU-skinned crowds and pooled visuals are already mobile-friendly |
| B06, B08 | Rook controller, melee combat, gore | Keyboard and mouse only |
| B09 | Zombie AI | none (sim) |
| B10 | Walls, breach, repair, first night | Repair is "hold E": needs a touch button |
| B11 | HUD and settings (Preact) | **Desktop-sized HUD, Esc-only menus** |
| B12 | Day/night cycle | Clock card: fits once compacted |
| B13 | Items and inventory | **Tab/I only, mouse drag, three-column layout** |
| B14 onwards | Scavenging, survival, crafting, building, farming, fishing, vehicles, boats, map and more | Not built yet: they'll be built mobile-ready (§8) |

### 1.3 What actually happens on an iPhone today

I ran the current build in Playwright's iPhone 13 and iPhone 17 Pro Max profiles (touch on, mobile viewport) and audited every control. The captures are in `docs/mockups/png/audit/`.

| Finding | Evidence |
|---|---|
| **No touch control at all.** Tapping or dragging doesn't move Rook; the input layer only reads keyboard and mouse pointers | `input.ts` ignores `pointerType === 'touch'` |
| **Menus can't be opened.** Quick settings (Esc) and the inventory (Tab/I) have no on-screen button | audit: 0 reachable menu buttons in the HUD |
| **The HUD fills about 45% of a landscape screen**, and the vitals card overlaps the clock card at 750 × 342 pt | `b13-iphone13-landscape-hud.png` |
| **In portrait, the quickbar and clock run off the screen** | `b13-iphone13-portrait-hud.png` |
| **Quick settings:** 9 of 20 controls are under 44 pt, 16 are off-screen without scrolling, and 3 are covered by other elements | audit numbers |
| **The inventory collapses to one column** with 300 pt cells; equipment and details sit off-screen | `b13-iphone13-landscape-inventory.png` |
| **Quality detection always picks Low on iPhones.** Safari has no `navigator.deviceMemory`, so the code assumes 4 GB, and Low's pixel-ratio cap of 0.75 renders blurry on a 3× screen | `quality.ts` `chooseTier` |
| Content warning: works, but 2 of 5 controls are under 44 pt | audit |
| No safe-area handling: HUD corners sit under the Dynamic Island and the home indicator in landscape | captures |
| No protection from Safari gestures: double-tap zoom, pinch-zoom of the page, long-press callouts, text selection | none in CSS/JS |

### 1.4 What's already good for mobile, and stays

- **Actions, not keys** (`input.ts`). Gameplay asks "is `attack` pressed?", so touch becomes one more source of the same actions.
- **The sim never sees devices.** Input becomes `player/input` commands and inventory becomes `inventory/op` commands. Touch reuses both, so nothing in `src/sim` changes for mobile.
- **The UI is DOM and Preact with theme tokens** (CSS variables): responsive layouts are CSS plus component variants, not a second UI.
- **Quality tiers, pooled visuals, an instanced and GPU-skinned crowd, a fixed 20 Hz sim, and a 220 kB bundle budget** (we're at 202 kB). Mobile performance builds on these.
- **`ScreenStack` and `GameUi`.** Menus are screens with pause rules; touch only adds buttons that push them.
- **`screenToWorldMove(axis, yaw)`** already takes a camera yaw, so camera rotation needs no movement changes.

---

## 2. Target devices and browsers

### 2.1 iPhones (first release)

Sizes are CSS points. "Safari" means the visible area with Safari's toolbars showing; "full" means the whole screen (home-screen app, or toolbars hidden). The Safari figures come from Playwright's device profiles.

| Model | Chip | Screen (portrait) | Landscape, Safari | Landscape, full |
|---|---|---|---|---|
| iPhone 13 mini | A15 | 375 × 812 | **712 × 327** (smallest) | 812 × 375 |
| iPhone 13 / 13 Pro / 14 / 16e / 17e | A15–A19 | 390 × 844 | 750 × 342 | 844 × 390 |
| iPhone 13 Pro Max / 14 Plus | A15 | 428 × 926 | 832 × 380 | 926 × 428 |
| iPhone 14 Pro / 15 / 15 Pro / 16 | A16–A18 | 393 × 852 | 734 × 343 | 852 × 393 |
| iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus | A16–A18 | 430 × 932 | 814 × 380 | 932 × 430 |
| iPhone 16 Pro / 17 / 17 Pro | A18 Pro / A19 | 402 × 874 | 756 × 352 | 874 × 402 |
| iPhone Air | A19 Pro | 420 × 912 | – | 912 × 420 |
| iPhone 16 Pro Max / 17 Pro Max | A18 Pro / A19 Pro | 440 × 956 | 838 × 390 | 956 × 440 |

**Design floor: 712 × 327 pt in landscape** (13 mini with Safari's toolbars). **Reference size: 852 × 393** (iPhone 15/16). The mockups are drawn at exactly that size, at 1 pt = 1 px. **Performance floor: iPhone 13 (A15).**

### 2.2 Browsers

- **Safari on iOS 17.0+** (on iOS 26 today). Every iOS browser uses the same WebKit engine (Chrome, Firefox, Edge, Brave), except EU builds that may use their own engines. Testing WebKit covers them all, and we smoke-test Chrome iOS by hand.
- **What the game relies on:**
  - WebGL 2 (iOS 15+)
  - `dvh`/`svh` units (Safari 15.4)
  - `env(safe-area-inset-*)`
  - Pointer Events with multi-touch
  - `CompressionStream` (16.4, for saves)
  - OffscreenCanvas (16.4; optional)
- **Proposed minimum: iOS 17.** Every iPhone 13–17 can update to iOS 26. iOS 16 can be added if you want it, and its cost is small.
- **Missing on iPhone, so designed around:**
  - Fullscreen API for elements: we offer **Add to Home Screen** instead, which gives a true full-screen app (§3.1).
  - Screen Orientation lock: we show a rotate card instead.
  - Vibration API: no haptics.
  - `deviceMemory`: we detect tier by screen and GPU instead.
  - Background audio: audio unlocks on the first tap (when audio arrives).

---

## 3. Platform behaviour (Safari on iPhone)

### 3.1 Viewport and full screen

- **Meta tag:** keep `viewport-fit=cover` and add `interactive-widget=resizes-content`.
- **Page zoom:** iOS ignores `user-scalable=no` for accessibility, so the page can't be zoomed by setting it. Instead, page zoom is blocked on the game surface itself:
  - `touch-action: none` on the canvas and the touch layer
  - `preventDefault` on Safari's `gesturestart` and `dblclick`
  - menus use `touch-action: pan-y` so they can still scroll
- **Sizing:** the game root uses `height: 100dvh`, so it follows Safari's toolbars as they show and hide. Resizes go through the existing `resize()` (renderer, camera, safe areas) via `ResizeObserver` and `visualViewport` events, debounced to one per frame.
- **Home-screen app (PWA):** add `manifest.webmanifest` (`display: fullscreen`, `orientation: landscape`), `apple-mobile-web-app-capable`, the status bar style and icons. Started from the home screen, the game runs full screen with no toolbars. A one-time, dismissible "Add to Home Screen for full screen" tip appears in the pause menu on iPhone. *Offline caching (a service worker) is not part of this plan; it can come later.*

### 3.2 Safe areas and edges

- CSS variables `--safe-t/r/b/l` come from `env(safe-area-inset-*)`, with a measured fallback.
- Landscape on Dynamic Island models gives 59 pt on the left and right and 21 pt at the bottom. Older notched models give about 47 pt. The game supports either side being the island side.
- **Nothing interactive goes in the safe-area gutters** (the hatched areas in mockup 43). Interactive elements also keep **at least 8 pt from the safe edge**, which keeps them clear of iOS's own edge swipes (back, home, Control Center).
- The 3D scene still draws edge to edge; only the HUD respects the safe area.

### 3.3 Orientation

| | Landscape | Portrait |
|---|---|---|
| Gameplay | Yes | **Paused behind a "Turn your phone sideways" card** (mockup 42 inset) |
| Menus (settings, inventory, map, content warning) | Yes | Yes: single-column layouts that scroll |

When the orientation changes: re-measure the safe areas, re-lay out the UI, keep the camera and sim state, and never reload. Switching to portrait mid-fight pauses the game the same way opening a menu does (and follows the night-pause setting).

### 3.4 Touch hygiene

These apply globally:
- `-webkit-tap-highlight-color: transparent`
- `-webkit-touch-callout: none`
- `user-select: none` (except text inputs)
- `overscroll-behavior: none` on the page; `contain` on scrolling panels
- Context menus disabled on the canvas
- No hover-only information: every tooltip has a tap or long-press equivalent

---

## 4. Touch controls (mockups 37 and 43)

### 4.1 Layout: two thumbs, two zones

The screen splits at about 40% of its width.

- **The left zone moves.** A floating stick appears wherever the thumb lands, so a lazy or off-centre grip still works.
- **The right zone turns the camera.** Drag rotates; pinch zooms.
- **Buttons sit on top of the zones.** A touch that starts on a button belongs to that button.
- **Each finger keeps the role it started with until it lifts.** That's what lets you move and fight at the same time without the controls fighting each other.

| Control | Size (pt) | Place | Does |
|---|---|---|---|
| Floating stick | 120 base, 52 knob | Left zone | Move (analogue). Past the rim = **sprint**; held 0.6 s = sprint lock |
| **Attack** | 84 | Bottom-right corner of the safe area | Tap: swing with aim assist. Hold and drag: aim the swing yourself |
| **Context** | 64, orange ring | Above Attack | Only appears when it applies: Repair, Pry, Loot, Talk, Build. Hold = the E key |
| Dodge | 58 | Left of Attack | Dodge in the stick direction (or facing) |
| Crouch | 52 | Arc above Dodge | Toggle crouch |
| Swap | 52 | Arc, outermost | Cycle the weapons bound in the quickbar |
| Quickbar 1–5 | 48 each | Bottom centre | Tap: wield or use. Long-press: rebind |
| Map, Inventory, Pause | 44 each | Top-right | The M, Tab and Esc keys |
| Vitals | 44 tall | Top-left | Tap: character sheet |
| Clock | 44 tall | Top-centre | Tap: map |

- **Spacing:** at least 8 pt between button edges. The buttons form an arc around Attack, and every pair of centres is farther apart than their two radii (checked in mockup 37).
- **Settings** (mockup 42, "Touch controls"):
  - button size S/M/L (×0.85 / 1 / ×1.2)
  - left-handed mirror
  - control opacity
  - aim assist on/off
  - camera turn: snap 45° or free
  - sprint lock on/off

### 4.2 Gestures

| Gesture | Where | Effect |
|---|---|---|
| Drag | Left zone | Move (floating stick) |
| Drag | Right zone, not on a button | Rotate the camera; snaps to the nearest 45° on release (unless "free" is set) |
| Pinch | Anywhere outside buttons | Zoom (same range as the wheel, saved the same way) |
| Tap | Attack | Swing at the best target in a front cone (aim assist) |
| Hold + drag | Attack | Manual aim: the drag direction is the swing direction (twin-stick style) |
| Hold | Context button | Repair, pry, loot (hold-to-interact, B14) |
| Tap / long-press | Quickbar slot | Wield or use / rebind |
| Two-finger drag / pinch / twist | Build mode and map | Pan / zoom / rotate (one finger places or pans) |

**Responsiveness:**
- Pointer events are read as they arrive and folded into the next `FrameInput`. Presses are queued (the sim already buffers them for about 120 ms), so a tap shorter than one sim tick is never lost.
- Buttons react visually on touch-down. Attack fires on touch-down, not touch-up.
- No 300 ms click delay: `touch-action` handles that.

### 4.3 Aim assist

Mouse players aim at the cursor, and touch players need an equivalent.
- **Tap Attack:** the swing goes toward the nearest living target in a 140° cone in front of Rook, within weapon reach + 1 m. With none, it goes the way Rook faces.
- **The query is a pure function over the sim's existing spatial grid.** It's read-only, deterministic, and adds no new sim state. It runs in `app/` and feeds the existing `aim` field of `player/input`. Desktop never uses it.

### 4.4 Camera rotation (also new on desktop)

You asked for touch-based camera rotation. Today the camera yaw is fixed at 45° (GAME_PLAN D5).
- **Proposal:** add yaw rotation for **both** platforms. On touch: drag in the right zone or two-finger twist. On desktop: right-drag or **Q / R**. It snaps to 45° steps by default.
- Movement already takes the yaw, so the work is the camera rig, a saved setting and tests.
- Walls and roofs that hide Rook from new angles are handled by the planned cut-away/dither (BUILD_PLAN §5.11). Until then, snapping to 45° steps keeps the hand-tuned views.
- *This changes an approved decision (D5), so it needs your OK (§9).*

### 4.5 Mode-specific controls (built in their own batches)

| Mode | Touch scheme |
|---|---|
| **Build** (B17) | Walking stops. One finger drags the ghost piece (it snaps; red = blocked), Rotate ↻ and Place ✓ sit at the bottom-right, the piece carousel at the bottom, and two fingers move the camera. Dusk slows while building (the B12 hook). *Mockup 40* |
| **Fishing** (B28) | Cast = drag back and release on the context button; reel = hold the button; tension = the same button's ring (one thumb) |
| **Farming** (B27) | Context button: Plant, Water or Harvest; tap a plot to target it |
| **Vehicles** (B33+) | The left stick steers; Gas and Brake replace Attack and Dodge; Horn and Lights sit in the arc; Exit is the context button |
| **Boats and shipbuilding** (B36+) | As vehicles (throttle as a vertical slider); the shipyard reuses the build-mode scheme |
| **Loot and scavenging** (B14) | Hold the context button to open; a loot sheet with **Take all** (64 pt) and tap-to-take rows |

---

## 5. HUD and menus: responsive design

### 5.1 Size classes, not separate versions

`platform/device` measures the screen once and again on every resize, and publishes a `layout` signal.

| Class | Rule | Gets |
|---|---|---|
| `phone-landscape` | short side ≤ 500 pt, landscape | Compact HUD (mockup 37), touch menus |
| `phone-portrait` | short side ≤ 500 pt, portrait | Rotate card during play; single-column menus |
| `tablet` | short side > 500 pt and coarse pointer | Desktop layout with touch controls on demand |
| `desktop` | everything else | Today's layout (mockup 36) |

- **Input mode** is separate from size class: `touch` or `keyboard-mouse`, chosen by **the last input used**. A touch laptop shows touch controls after a touch and hides them after a key press. Button hints follow the input mode ("Click" vs. "tap", key badges).
- **`?device=phone|tablet|desktop`** forces the layout for testing and support.
- **UI scale:** layout lengths are tokens (`--ll-u`, the touch target size, gaps), set per class, so components don't hard-code pixels. The existing B11 theme tokens (dark/light, opacity) are unchanged.

### 5.2 Rules every screen follows

1. **Tap targets are at least 44 × 44 pt**, and the hit area is enlarged with padding even where the drawing is smaller (chips, pins).
2. **Nothing interactive sits in a safe-area gutter**, and nothing within 8 pt of a safe edge.
3. **No overlaps.** An automated audit checks every control's centre with `elementFromPoint` (§7.2).
4. **No hover and no right-click dependence.** Right-click → action panel, hover → tap or long-press, drag → long-press-drag or tap-then-tap.
5. **Scrolling belongs to panels, not the page.** Scrolling panels use `touch-action: pan-y` with `overscroll-behavior: contain`. While a menu is open the touch controls are removed (not just hidden), so a scroll gesture can't move Rook. The game surface uses `touch-action: none`, so gameplay gestures never scroll a panel.
6. **Every menu shows Back and Close (44 pt)** inside the safe area. No menu depends on Esc.
7. **One tab bar for every full menu** (Backpack · Crafting · Map · Skills · Journal, mockup 08), scrolling sideways when it doesn't fit.
8. **Text:** at least 12 pt for labels and 11 pt for secondary text. Numbers stay readable at 3×. Font scaling comes with accessibility (B56).

### 5.3 Screen by screen

| Screen | Exists? | Desktop | Phone (landscape) | Mockup |
|---|---|---|---|---|
| **Gameplay HUD** | B11–B13 | Today's layout, plus clickable Map/Bag/Pause buttons, clickable action buttons, camera-key hint | Compact strip (44 pt), stick / quickbar / action arc, feed limited to 2 lines, context button | 36, 37, 43 |
| **Main menu** | not yet (B57) | Centred card list | Same component, 52 pt rows, safe-area aware; the content warning works in portrait | (42 style) |
| **Pause and settings** | B11 (quick settings sheet) | Esc opens the rail + sheet (unifies today's sheet with the new rail) | Pause button opens a left rail (48 pt rows) + right sheet; sliders with 28 pt thumbs on 44 pt rows; a new **Touch controls** section | 42 |
| **Content warning and parental lock** | B11 | Unchanged | Larger choices; numeric keypad for the PIN (`inputmode=numeric`); scrolls in portrait | – |
| **Inventory** | B13 | Today's 3-column screen | Segmented switch Equipped · Backpack · Stash; 62 pt cells; **tap-then-act panel** (Wield, To stash, Split, Drop, Bind 1–5); long-press to drag | 38 |
| **Crafting** | B18 | 3 columns (mockup 08) | List and details; station chips; **hold to craft** (by hand; station recipes queue); Track | 39 |
| **Base building** | B17 | Mockup 07 | Ghost drag, carousel, ↻ and ✓, two-finger camera | 40 |
| **Farming / fishing** | B27 / B28 | Mockups 27, 28 | Context-button schemes (§4.5); plot and spot cards as bottom sheets | – |
| **Vehicles / shipyard** | B33–B38 | Mockups 25, 26 | Vehicle controls (§4.5); garage and shipyard use the list + detail pattern of mockup 39 | – |
| **World map** | B31 | Mockup 05 | Full screen; pinch/pan; pin card on the right; zoom, recentre and layer toggles at the bottom-left | 41 |
| **Character / skills** | B20 | Mockup 11 | Tabs; 2-column stat cards; skill tree pans like the map | – |
| **Loot and scavenging** | B14 | Panel beside the container | Bottom sheet: Take all + rows; long-press for details | – |
| **Dawn report, journal, radio, trader** | later | Mockups 11, 19, 22 | List + detail pattern, scroll-safe | – |

---

## 6. Performance on iPhone (Three.js)

### 6.1 Targets

| | iPhone 13–14 (A15/A16) | iPhone 15–17 (A16–A19) |
|---|---|---|
| Frame rate | **60 fps** exploring, ≥ 30 fps in the worst horde (adaptive) | 60 fps everywhere |
| Battery saver (setting) | 30 fps cap, lower resolution | Same |
| Tab memory | < 900 MB total (iOS kills tabs at roughly 1.5 GB on 4 GB devices) | < 1.2 GB |
| First load | < 3 s to the content warning on 5G; the startup JS stays under 240 kB (menus load on demand, ADR 0019; raised from 220 kB in B21) | – |

**Measurement:** the existing `?bench=1` benchmark (G0) gains a mobile run, and the debug overlay shows frame time, the dynamic-resolution scale and JS heap where available.

### 6.2 What changes

1. **New `mobile` quality preset** (between Low and Medium) and **detection that works on iPhones**:
   - **Tier choice:** coarse pointer + Apple GPU + screen class → `mobile`. A device-capability probe (shader precision, max texture size) plus a 2-second frame-time probe on first launch can raise it to Medium on 15 Pro and later. The result is saved, and the graphics setting (B11) still overrides it.
   - **Pixel ratio:** cap at 2× (not 3×), then scale dynamically.
   - **Shadows:** one 1024 px directional shadow map fitted to the view (already fitted and texel-snapped). Crowd shadows are off on mobile, so only heroes and Rook cast them.
   - **No GTAO**, no MSAA (FXAA is not needed at 2×).
   - **Grass:** 30% density.
   - **Hero zombies:** fewer posed per frame (≤ 8 instead of 16).
2. **Dynamic resolution governor:** a smoothed frame-time controller scales the render size between 0.6× and 1.0× of the pixel ratio, in small steps with hysteresis. It reacts to thermal throttling over long sessions. It lives in `render/` and never touches the sim.
3. **Frame pacing:** 60 or 30 fps (setting). The game renders less often while a menu covers it. It already pauses when hidden (B02); it also releases WebGL memory on `pagehide` and restores it when the page comes back.
4. **Draw calls and geometry:**
   - The existing static batching (about a dozen draws for the street) and one-draw-per-archetype crowds already fit.
   - Budgets on mobile: ≤ 120 draws, ≤ 250k triangles.
   - **Distance LOD** for props and buildings as the map grows (B31): simpler builder variants generated once.
   - The crowd already has a hero/crowd LOD split.
5. **Textures:** the look is mostly vertex colours plus one small grain texture. When textures arrive (realism sample, later batches), they ship as **KTX2/Basis** (WebGL 2 compressed formats on iOS) with mipmaps, and with a mobile size cap of 1024.
6. **Memory:**
   - Pooled visuals, particles, decals and damage numbers already exist; they get pool sizes per tier.
   - Geometry and materials are disposed on unload (`disposeObject`).
   - Map tiles stream in and out (B31) with a mobile budget.
   - A heap watchdog (`performance.memory` where present, otherwise counted allocations) trims pools and lowers the tier before iOS would kill the tab.
   - Autosave at safe points (B21) protects progress against tab kills.
7. **Simulation:** the fixed 20 Hz sim costs under 1 ms per tick for 300 zombies on desktop. On mobile the AI already runs at lower detail beyond 32 m. The plan adds a check that simulation costs < 3 ms per tick on the iPhone 13 profile, and caps catch-up ticks per frame so a slow frame can't spiral.
8. **Visual identity:** the mobile tier keeps the low-poly, flat-shaded mockup-16 look (same palette, same golden-hour lighting and time-of-day blends, same blood settings). It trades GTAO, grass density and resolution for frame rate. That's the same trade the approved quality-tier mockup (15) shows.

---

## 7. Testing plan

### 7.1 Automated (CI, every PR)

| Suite | How | Covers |
|---|---|---|
| **Mobile projects in Playwright** | Projects for iPhone 13 (landscape + portrait), iPhone 15 landscape, iPhone 17 Pro Max landscape, iPhone 13 mini landscape (the 712 × 327 floor). Chromium emulation with `hasTouch`/`isMobile` | Layout, touch, every screen |
| **WebKit project** | Playwright WebKit 26.6 (Safari 26's engine) with the iPhone 15 profile, installed in CI next to Chromium | Safari-specific CSS, events and WebGL 2 |
| **Touch e2e** | Real multi-touch through the DevTools protocol (`Input.dispatchTouchEvent`). Two fingers at once: stick + attack, pinch, twist | Moving while attacking, sprint at the rim, camera rotate and pinch, hold-to-interact, quickbar tap and long-press, inventory long-press drag, scroll in every panel |
| **Hit-target audit** | One helper run on **every screen in every mobile project**. Each visible control must be ≥ 44 pt, inside the safe area, not covered (`elementFromPoint` at its centre), and reachable (a tap changes something) | The "every element works by touch" rule |
| **Scroll vs. gameplay** | Scroll each panel by touch-drag: the panel scrolls, Rook doesn't move, the page doesn't move | Interference both ways |
| **Orientation** | Swap viewports mid-game and mid-menu: layout reflows, the game pauses in portrait, state is kept | Rotation |
| **Mobile visual goldens** | HUD, inventory, settings and the rotate card at 852 × 393 and 750 × 342 | Layout regressions |
| **Mobile perf budgets** | The existing `budgets.spec` runs on the mobile tier: draws, triangles, sim ms per tick, heap | Performance regressions |
| **Unit tests** | Size-class rules, safe-area maths, stick dead zone and rim, gesture recogniser (pure functions), aim-assist selection, the dynamic-resolution controller | Logic |

The current 29 desktop tests keep running unchanged: **desktop can't regress unnoticed.**

### 7.2 On real iPhones (every batch)

Emulators don't run Apple's GPU, thermals or Safari's exact gestures, so each batch also gets a real-device pass:

1. Every PR gets its Cloudflare preview link. The PR description gets a **QR code** for it, and an "iPhone checklist" section.
2. **You** (or I, through a device cloud such as BrowserStack App Live or Automate, if you'd like to add an account; it's optional) open it on an iPhone:
   - Safari, then Add to Home Screen
   - landscape and portrait
   - the batch's own checklist plus a 2-minute smoke run: move, fight, open every menu, rotate the phone, lock and unlock the phone
3. Results go in the PR. If you test, a short reply ("iPhone 14: OK" or what broke) is enough.

**Which iPhones do you have?** Knowing the actual models (and iOS versions) lets me set the right perf floor.

### 7.3 Definition of done, from M1 on

A batch is done only when:
- the desktop suite, the mobile suites and the hit-target audit pass
- the iPhone checklist on the preview link is done (or explicitly deferred by you)
- the main CI and production checks pass (as now)

---

## 8. Fitting into the Game Plan and Build Plan

### 8.1 Existing systems that change

| System | Change |
|---|---|
| `platform/input.ts` | Read `pointerType === 'touch'`. Add a `TouchControls` source (stick, buttons, gestures) feeding the same actions. Track the input mode (last used). |
| `platform/device.ts` | Grows into `DeviceProfile` + `layout` signal: size class, orientation, safe areas, pointer type, Apple GPU detection. |
| `render/quality.ts` | `mobile` preset; iOS-aware `chooseTier`; probe + saved result. |
| `render/renderer.ts`, `worldView.ts` | Pixel-ratio cap, dynamic resolution, frame cap, lose/restore context. |
| `render/cameraRig.ts` | Yaw rotation (snap/free) + pinch zoom input (wheel zoom already exists). |
| `app/game.ts`, `app/gameUi.ts` | Orientation pause, layout signal into the UI, the touch layer mounted with the HUD, menus opened from buttons. |
| `ui/theme.css` | Size-class tokens, safe-area variables, touch hygiene, `dvh`. |
| `ui/hud/Hud.tsx` | Compact layout variant; buttons are real buttons (action dispatch); top-right Map/Bag/Pause. |
| `ui/menus/*` | Quick settings becomes the pause rail + sheet; Touch controls section; content warning sizes. |
| `ui/inventory/*` | Phone layout: segmented switch, tap-then-act panel, long-press drag (B13's data and commands unchanged). |
| `core/settings.ts` | New fields: touch button size, handedness, opacity, aim assist, camera turn mode, sprint lock, frame cap. Validated the same way. |
| `index.html`, `public/` | Meta tags, manifest, icons. |
| `playwright.config.ts`, CI | Mobile + WebKit projects; WebKit install. |
| **Unchanged** | `src/sim/**`, `src/content/**`, `src/assets/**`, saves. The touch path reuses the existing commands. |

### 8.2 New components

| Component | Where | What |
|---|---|---|
| `DeviceProfile`, `layout` signal | `src/platform/device.ts` | Size class, orientation, safe areas, input mode |
| `TouchControls` | `src/platform/touch/` | Pointer tracking, floating stick, gesture recogniser (pure, unit-tested), finger ownership |
| `aimAssist()` | `src/app/aim.ts` (reads the sim grid) | Target choice for tap-to-attack |
| `TouchOverlay` | `src/ui/touch/` | Stick + action arc + context button (Preact), sized by tokens; hidden in menus |
| `RotateCard` | `src/ui/menus/` | Portrait pause card |
| `PauseMenu` (rail) | `src/ui/menus/` | Hub for settings, touch controls, character, help (desktop too) |
| `ResolutionGovernor` | `src/render/resolution.ts` | Dynamic resolution + frame cap |
| `touch`, `hitTargets` helpers | `tests/support/` | Multi-touch driver, audit |
| PWA files | `public/` | `manifest.webmanifest`, icons |

### 8.3 How desktop and mobile share gameplay logic

```
keyboard/mouse ─┐                          ┌─ player/input  ─┐
touch controls ─┼─► actions + FrameInput ──┤                 ├─► Simulation (unchanged)
gamepad (B56) ──┘     (platform/input)     └─ inventory/op ──┘
                                │
                     layout signal (platform/device)
                                │
                  Preact UI: same components, size-class layouts
```

There's one gameplay path. The only device-specific code is input capture and layout.

### 8.4 Batches

| Batch | When | Scope |
|---|---|---|
| **M1 · Mobile foundations** | **next (before B14)** | `DeviceProfile` and the layout signal; viewport, safe areas and touch hygiene; PWA manifest; **touch controls** (stick, action arc, context button, quickbar tap, camera rotate and pinch, aim assist); camera yaw on desktop too; **compact HUD**; rotate card; **mobile quality tier**, iOS detection, pixel-ratio cap, dynamic resolution, frame cap; mobile and WebKit Playwright projects; touch e2e; hit-target audit for the HUD |
| **M2 · Mobile menus and gates** | right after M1 | Pause rail + settings sheet (both platforms); Touch controls settings; phone inventory (tap-then-act, long-press drag); content warning sizes; scroll-safety rules; orientation tests; mobile visual goldens and perf budgets; audit on every screen; device-testing checklist in the PR template; docs (ADR, ARCHITECTURE, PROGRESS) |
| **B14 → B54** | as planned | **Each batch now ships both layouts** of whatever UI it adds (§5.3 says how), and passes the mobile suites (definition of done, §7.3) |
| **B55 · Mobile polish** (re-scoped) | as planned | Real-device performance tuning across 13–17; iPad layout polish; Android Chrome check (new devices are easy once the architecture exists); battery profiling; offline-ready app (optional) |
| **B56 · Accessibility, rebinding, gamepad** | as planned | Gamepad joins the same action layer; text scale; remappable touch layout |

Expected cost: M1 and M2 are each about the size of B11.

### 8.5 GitHub and Cloudflare workflow

1. **Branch → PR.** CI runs the desktop suites (as now) plus the Chromium mobile and WebKit iPhone projects, and the hit-target audit. CI time grows from about 6 to about 9 minutes.
2. **Cloudflare preview.** The PR description includes a QR code and the iPhone checklist.
3. **Merge** only when CI and Cloudflare are green and the iPhone checklist is done or deferred by you.
4. **After merge:** check main CI, then a production smoke test at desktop and iPhone sizes (I already do the desktop one).
5. **After each batch:** review and organise the repo, and re-run the mobile audit on all screens (already part of "maint").

---

## 9. Decisions (all approved as recommended)

| # | Question | Decision (2026-11-08) |
|---|---|---|
| **Q1** | Gameplay orientation | **Landscape only for gameplay** (as already approved in mockup 12 and BUILD_PLAN §5.13). Menus work in both. Portrait gameplay would mean a whole second HUD and a cramped view. |
| **Q2** | Camera rotation (changes D5, the fixed 45° yaw) | **Add it on both platforms, snapping to 45° by default**, with a free option in settings. |
| **Q3** | Aim assist on touch | **On by default for touch** (off/on in settings). Never on mouse. |
| **Q4** | When to do mobile | **M1 and M2 now (before B14)**, then mobile-ready every batch. The alternative (keeping B55) means adapting about 50 batches of UI later. |
| **Q5** | Minimum iOS | **iOS 17+.** Every iPhone 13–17 can update to iOS 26; 17 covers players who haven't updated. |
| **Q6** | Real-device testing | You test each PR's preview on your **iPhone 13 Pro Max** and **iPhone 17 Pro Max**. A device-cloud account can be added later. |
| **Q7** | Add to Home Screen tip | **Yes**, once, in the pause menu on iPhone. |
| **Q8** | Performance target on iPhone 13 | **60 fps exploring, ≥ 30 fps in the worst horde**, with a 30 fps battery-saver option. |

---

## 10. Edits to the plans once you approve

- **GAME_PLAN.md:**
  - §18 HUD and controls: the touch scheme (§4), size classes (§5.1) and the rule list (§5.2)
  - D5: the camera-rotation amendment (if Q2 is yes)
  - §21 Definition of a complete game: "every screen passes the touch audit on iPhone 13–17"
  - mockup index: 36–43
- **BUILD_PLAN.md:**
  - §5.13: iPhone specifics from §2–§3
  - §5.17 and §5.18: the layout signal and the touch source
  - §6: insert M1 and M2 before B14, re-scope B55, add the mobile line to every UI batch's "Done when"
  - §7.4: mobile perf budgets
  - §8: mobile CI projects and the device checklist
- **ARCHITECTURE.md:** `platform/touch/`, `ui/touch/`, the device profile and the resolution governor
- **README:** mobile controls and the "Add to Home Screen" note
- **New ADRs:** "Responsive UI and device profiles", "Touch input", and "Mobile rendering tier" (written in M1/M2)

---

## Mockups

| # | File | Shows |
|---|---|---|
| 36 | `docs/mockups/png/36-desktop-hud.png` | Desktop HUD (real B13 capture), with the shared additions outlined |
| 37 | `docs/mockups/png/37-iphone-hud.png` | iPhone gameplay HUD at true size (852 × 393 pt) |
| 38 | `docs/mockups/png/38-mobile-inventory.png` | Mobile inventory (tap-then-act) |
| 39 | `docs/mockups/png/39-mobile-crafting.png` | Mobile crafting (list, detail, hold to craft) |
| 40 | `docs/mockups/png/40-mobile-build.png` | Mobile base building (ghost, carousel, ↻ ✓) |
| 41 | `docs/mockups/png/41-mobile-map.png` | Mobile world map (pinch, pan, pin card) |
| 42 | `docs/mockups/png/42-mobile-settings.png` | Pause hub, touch-control settings, portrait rotate card |
| 43 | `docs/mockups/png/43-touch-controls.png` | Touch control layout: zones, sizes, safe areas, gestures |
| – | `docs/mockups/png/audit/b13-*.png` | Today's build on an iPhone 13 (the problems §1.3 lists) |

The in-game backgrounds are real renders of the current build (medium tier) at iPhone resolution. The overlays are HTML/CSS drawn at true point size, so a 44 pt button in a mockup is 44 pt on the phone. Sources: `tools/mockups/src/36–43-*.html`, `mobile.css`, `mobile.js`.
