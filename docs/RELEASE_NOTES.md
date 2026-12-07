# Last Light 1.0: release notes

**Version 1.0.0 · 2026-12-06 · free, in the browser:** https://last-light-35i.pages.dev (about page: https://last-light-35i.pages.dev/about/)

Last Light is an open-world zombie survival game with a top-down camera. You play Rook, alone at a cabin on the edge of Pinewood. By day you scavenge, craft and build. At dusk the radio says what's coming. At night you hold the walls. Repair the relay masts, survive the Final Night and be rescued, or play Endless.

## What's in 1.0
- **Two maps.** Pinewood Hollow (forest, Mirror Lake, the river, Millbrook, the coast, the marsh, the flooded Lowtown and the lighthouse isle) and Harbor City (downtown rooftops, ziplines, the docks and the harbor). Each map has its own save; perks, blueprints and cosmetics carry to any new game.
- **Three ways to play.** Campaign (masts → Final Night → rescue), Endless (no rescue) and Custom (day length, horde size, loot, masts needed, permadeath), on Easy, Normal or Hard.
- **Day:** scavenging with noise and stealth, a flashlight, silent takedowns, food, water, infection, crafting with stations and a tech tree, perks in four trees, a journal of notes and tapes, daily and weekly challenges.
- **Night:** a director that plans each night (a forecast at dusk, waves that go for the weakest wall, Big Nights, a boss), walls, gates and traps in four tiers, power, floodlights, base levels from the Cabin to the Haven, and a siege simulation for when you're away.
- **The roster:** walkers, runners, armored walkers, brutes, the Drowned, crawlers, screamers, bloaters and the horde boss; roaming hordes and Horde Tides that can be lured, blocked and blown off bridges.
- **Company:** Scout the dog (follow, stay, guard, lure, fetch; he never dies), up to four survivors with jobs, and Mack the trader.
- **Travel:** a pickup, motorbike, trailer, van and armored truck; a raft, rowboat, motorboat and a trawler restored at the shipyard; outposts and fast travel by day.
- **The world:** fishing (sixteen species), farming (eight crops, fields and greenhouses), weather and hazards (rain, fog, heat, storms, lightning, fire, toxic zones, cold), the power grid to bring back, two signature sites with keys and safe rooms.
- **Polish:** a Pinewood tutorial, tooltips, photo mode, an offline-ready app, phones, tablets and desktops, sound and music, and the accessibility list below.

## Since 1.0 (on the live build, toward 1.1)
The version stays 1.0.0 until 1.1. These are already live:
- **Night light (B66).** Nights stay dark but readable: a cool moon, a moonlit rim around Rook, zombies and fences, a flashlight beam with dust in it, and colour grading by time of day and weather. Lit windows glow at night, mist lies low at dawn and on fog days, fireflies come out on clear nights, and grass and trees move in the wind. On High, light shafts at sunrise and sunset and roads that shine in the rain. Low keeps the rim and the grading only.
- **The opening (B65).** A title screen over a live dusk scene (Continue · Day N, New game, Settings, Credits). A new Pinewood game starts with a 45-second intro in the game's engine: the Crew 7 radio call, the town's lights going out, the van, the cabin and the relay mast. It's captioned, skippable with one press, and still panels with reduce motion. Tutorial 2.0 teaches Days 1–3 (Day 1: move, search, pick a weapon, fight, eat and drink, craft, repair the gate; Day 2: Scout's commands and water; Day 3: the first mast), with an objective line under the clock. Hints, at most one every 90 seconds, can be turned off in Settings → Gameplay, and each one shown is kept on the Journal's Field notes page.
- **The home lot (B64).** Rook's home sits on a bending street, with a driveway, a shed and the Crew 7 van, and the map's edges show what stops you.
- **Held items (B63).** What the quickbar picks is what Rook holds, each with its own model.
- **Safety net (B62).** A save from a newer build loads in an older one and saves back whole.

## Controls
Every key and gamepad button can be changed in Settings → Controls. The full list is in the game under Pause → Help.

### Keyboard and mouse
| Key | Action |
|---|---|
| WASD / arrows | move |
| Click / F | swing (toward the cursor) |
| Shift / C / Space | sprint / crouch / dodge |
| E (hold) | search, repair a wall, talk, fish, enter a vehicle: whatever the prompt says |
| E behind a zombie | silent takedown (crouch to sneak) |
| 1–5 / X | quickbar / swap weapon |
| L | flashlight |
| Q / R, right-drag | turn the camera |
| Wheel, + / − | zoom |
| V | perspective / isometric |
| Tab / I | inventory (Crafting is the second tab) |
| B | build mode (click places, R rotates, U upgrades, X demolishes) |
| M | map |
| G | Scout's commands |
| H | ring the bell between waves (the next wave now, more XP) |
| P | photo mode (Enter takes the photo, G grid, P leaves) |
| Esc | pause menu |

### Gamepad (standard layout)
| Button | Action |
|---|---|
| Left stick / L3 | move, drive and row / sprint |
| Right stick | turn the camera (up or down zooms) |
| RT / A / B | attack / interact / dodge |
| X / Y | swap weapon / build mode |
| LB / RB / LT | Scout / flashlight / crouch |
| R3 | ring the bell |
| D-pad | quickbar |
| View / Menu | inventory / pause |

In menus the d-pad moves between controls, A chooses, B goes back, and LB and RB switch tabs.

### Touch
| Gesture | Action |
|---|---|
| Left thumb | move (push past the rim to sprint) |
| Hand button | hold to do what the prompt says |
| Attack | hold to keep swinging, drag to aim |
| Drag on the right / pinch | turn the camera / zoom |
| Quickbar | tap to wield or use |
| Build button | drag the ghost, ↻ rotates, ✓ places |
| Inventory | tap an item, then an action; hold to drag |

## Accessibility and settings
Text size 100–150%, reduce motion, reduce flashing, two colour-blind palettes (with shape cues, never colour alone), subtitles for important sounds with a direction arrow, rebinding for keys and pad, gamepad menus, blood and gore off/low/full behind a content warning with an optional PIN lock, HUD theme and opacity, hints on or off (B65), graphics tiers with dynamic resolution, screen shake.

## Requirements
- A current browser with WebGL 2: Chrome, Edge, Safari or Firefox, on a desktop, tablet or phone (phones in landscape). Tested in CI on desktop Chromium, Android Chromium, iPhone WebKit, desktop WebKit and Firefox.
- Saves live in the browser (IndexedDB). Pause → Save exports a backup file and imports one, also into another browser.
- After one visit online the game starts and plays offline. A new version shows "Restart to update" on the Save page.
- On iPhone and iPad: Share → Add to Home Screen plays it full screen.

## Known issues (P2)
No P0 or P1 bug is open. These are known and accepted for 1.0:
- Looting takes everything that fits; there's no per-item loot sheet. The inventory has no Drop: spare materials go to the stash.
- Building pieces have no build time and there's no "Repair all".
- Saves never happen at night: closing the game mid-night continues from that evening's dusk save. Zombies aren't saved. One save slot per map.
- Zombies overlap a little at the front of a big crowd before they sidestep.
- A graphics tier change applies after a reload (there's a Reload button).
- The UI asks for the Outfit font and uses the system font where it isn't installed, so text looks slightly different between devices.
- Real-phone frame rates haven't been measured by the developer: emulators run WebGL in software. Every scene is within its tier's draw and triangle budgets.
- `npm audit` lists moderate advisories in dev-only tooling. Production dependencies have none.

## Credits and licences
- Built with three.js (MIT), bitECS (MPL-2.0), Valibot (MIT), Preact and Preact Signals (MIT). Their licences ship with the game as [`THIRD_PARTY_LICENSES.txt`](https://last-light-35i.pages.dev/THIRD_PARTY_LICENSES.txt).
- The 3D art is made in code. The sounds and music are CC0 recordings from OpenGameArt.org; every pack and author is in [`CREDITS.md`](CREDITS.md) and in the game under Pause → Help → Credits.
- The history of every change is in [`CHANGELOG.md`](CHANGELOG.md).
