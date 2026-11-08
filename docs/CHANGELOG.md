# Changelog

All notable changes, newest first. Versions follow semantic versioning (`v0.1.0` at G1 … `v1.0.0` at G6).

## [Unreleased]
### Added
- M2: every menu works by touch: a pause menu with a rail (Resume, Settings, Touch controls, Help) on desktop and phones, touch-control settings, a phone inventory (Equipped · Backpack · Stash, tap then act, hold to drag, Split ½), a one-time Add to Home Screen tip, bigger touch targets everywhere, mobile visual goldens and mobile-tier perf budgets.
- M1: mobile foundations: touch controls on phones (floating stick with sprint, an action arc with Attack, Dodge, Crouch, Swap and the context action, camera drag and pinch zoom, tappable quickbar), aim assist for touch, a compact phone HUD inside the safe areas, a rotate card in portrait, a mobile graphics tier with dynamic resolution and an optional battery saver, Add to Home Screen support; on desktop Q/R and right-drag turn the camera (snapping to 45°), X swaps weapons and the HUD buttons are clickable; mobile tests on Chromium and WebKit.
- B13: items and inventory: a 12-slot backpack, equipment slots, a home stash, quickbar keys 1–5, weapons as items with their own wear, a bag dropped on going down (recovered by walking over it), and the inventory screen (Tab or I) with drag and drop and full keyboard control; a starting kit from content.
- B12: the day/night cycle: a deterministic clock (day, dusk, night, dawn; ~13.5 min) with days counted, light that changes through the day, nights whose waves come at nightfall and stand down at dawn, a dusk slow-down hook for build mode, and the clock card in the HUD (`?time=day|dusk|night|dawn`).
- B11: the HUD (vitals, night card, feed, weapon and quickbar, action hints, repair prompt, restyled damage numbers) in Preact with Dark/Light/Auto themes and opacity; quick settings on Esc (blood, damage numbers, camera mode, FOV, zoom, shake, graphics tier, night pause), all saved; a first-launch content warning with an optional parental PIN lock; full keyboard navigation in menus.
- B10: the base and the first night (`?night=first-night`): barricade walls with HP that zombies batter down (brutes hardest), breaches open a path, hold E to repair or rebuild, a night director (dusk, two waves, gap, dawn) with a banner, going down drops a backpack with your weapon and you get up at home to fetch it. Claws and swings no longer pass through walls.
- B09: zombie AI: behavior trees and utility targeting, sight (crouch helps), hearing (noise from swings and sprinting), nav grid and flow fields, walkers that crowd and claw, runners that flank, stuck handling, simulation LOD. Rook can be hurt, goes down and gets back up (placeholder until B14).
- B08: melee combat (click/F swings toward the cursor, weapon data, impact-frame arc sweeps, armor, crits, knockback, stagger, death, durability and breaking), feedback tiers (screen shake, hit-stop, particles, damage numbers), blood with an Off/Low/Full setting (sprays, splats, pools that fade), zombie hit and death animations, settings (`?gore=`, `?damagenumbers=`, `?shake=`), arena test group (`?spawns=arena`).
- B07: animation system: Rook and zombie clip libraries (locomotion, dodge, swing, hit, pry, build, death, claw, bang), blending and crossfades, procedural lean, breathing and look-at, hero-posed zombies near Rook (they look at him), crowbar attachment socket, animation viewer (`?animdev=1`).
- B06: Rook controller (walk, sprint, crouch, dodge with invulnerability frames, stamina, input buffering) and world collision (builder footprints, spatial hash, sliding, no tunnelling). The camera now follows the interpolated position (smoother on high-refresh screens).
- B05: instanced, animated zombie crowds (rigid-part skinning from a baked animation texture, one draw call per archetype, per-instance culling), knee joints and a crowd level of detail, an animation clip format, a 300-zombie perf scene (`?spawns=crowd-300`), a device benchmark (`?bench=1`) and a crowd look-dev golden (`?lookdev=crowd`).
- B04: content and data layer: JSON content with valibot schemas and cross-reference checks (`npm run content`), item/weapon/zombie/loot/balance data, zombies spawned from data on the street, and pooled visuals.
- B03: the mockup-16 look in the engine: procedural asset builders (terrain, buildings, props, vegetation, characters), lighting presets with fitted shadows, GTAO on High, a perspective/orthographic camera rig with zoom and shake, static batching, and the mockup-16 street as the play scene (`?lookdev=1`, `?light=`).
- B02: engine core: fixed 20 Hz simulation with smooth interpolation, ECS world, seeded RNG, events, commands, feature flags and modules, input actions, pause screen, auto quality tiers, render bridge, follow camera, debug overlay (`?debug=1`). Test probe moves with WASD.
- B01: project scaffold (Vite, TypeScript, Three.js r186), CI with all quality gates, Cloudflare Pages build config, and a "Hello, Last Light" test scene with a build label.

### Changed
- M2: Esc opens the pause menu (quick settings are its Settings page); camera turn and battery saver are in Settings; the content warning's lock is a switch; a swipe that starts on an inventory item scrolls the grid; menus open in portrait.
- M1: the camera can turn (movement follows it); settings gained camera turn, aim assist, touch size, left-handed, touch opacity, sprint lock and battery saver.
- B13: going down drops the whole backpack and weapon in a bag (was the weapon only); feature modules live in `src/features/`, one file each.
- B12: the default page is now the day/night loop (Rook starts at home in the morning); `?spawns=…` pages are a sandbox with fixed lighting. Auto HUD theme and night pause follow the clock.
- B11: Esc opens quick settings (replacing the plain pause overlay); the build label moved to the top-right.
- B06: the sandbox test probe is gone; Rook is the player. CI actions moved to their Node 24 versions.
- B03: Rook replaces the orange test probe. Keyboard: V camera mode, mouse wheel or +/− zoom.
- Mockup renderer moved from `docs/mockups/` to `tools/mockups/`.
