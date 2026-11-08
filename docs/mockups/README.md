# Last Light: mockups 05–43

These pre-production UI and gameplay mockups continue the original deck (01–04).

**v2:** the in-game screens are **real Three.js r186 renders** of the proposed "stylized realism, low-poly at heart" look: flat-shaded PBR, one shadowed sun, hemisphere fill, fog, GTAO and floodlight spotlights. The HUD and menu overlays are HTML/CSS on top of those renders.

| File | Mockup | Source |
|---|---|---|
| `png/05-world-map.png` | Open world, tile by tile (map screen) | SVG |
| `png/06-exploration-hud.png` | Exploration HUD (day) | Three.js + HUD |
| `png/07-build-mode.png` | Base building mode (dusk) | Three.js + HUD |
| `png/08-inventory-crafting.png` | Inventory and crafting | Menu + Three.js preview |
| `png/09-maps.png` | Multiple maps | Three.js biome tiles |
| `png/10-threats.png` | Zombies and environmental threats | Three.js portraits |
| `png/11-dawn-progression.png` | Dawn report and progression | Menu |
| `png/12-mobile.png` | Mobile / touch layout | Three.js (medium tier) + HUD |
| `png/13-visual-target.png` | Art-direction target | Three.js hero render |
| `png/14-night-defense.png` | Night defense / breach | Three.js + HUD |
| `png/15-quality-tiers.png` | Low / Medium / High quality tiers | Three.js ×3 |
| `png/16-style-sample-v3.png` | v3 style sample: more realistic look, blood on kill, perspective camera, HUD theme setting | Three.js + HUD |
| `png/17-dog-companion.png` | Dog companion (Scout) at a night breach | Three.js + HUD |
| `png/18-survivors-base.png` | Survivors at work and visible base upgrades | Three.js + HUD |
| `png/19-radio-trader.png` | Radio events and the wandering trader | Menu + Three.js |
| `png/20-weather.png` | Weather that changes play (rain) | Three.js + HUD |
| `png/21-photo-mode.png` | Photo mode | Three.js + UI |
| `png/22-journal-challenges.png` | Journal and lore, daily and weekly challenges | Menu |
| `png/23-long-game.png` | Zombies that change, co-op, seasons, hard mode, "won't add" | Menu + Three.js |
| `png/24-waterways.png` | Coast, river, lighthouse isle, dock, boats, boat HUD | Three.js + HUD |
| `png/25-vehicles.png` | Garage and vehicle builder | Menu + Three.js |
| `png/26-shipyard.png` | Boat types and upgrades | Menu + Three.js |
| `png/27-farming.png` | Farming inside and outside the walls | Three.js + HUD |
| `png/28-fishing.png` | River fishing at dawn | Three.js + HUD |
| `png/29-unique-features.png` | Rekindle the Grid and Horde Tides | Menu + Three.js |
| `png/30-full-base.png` | The whole home base at level 5, with sizes | Three.js + HUD |
| `png/31-island-option.png` | Island outpost option, to scale | Menu + Three.js |
| `png/32-full-base-diorama.png` | The whole base in the original deck style (floating diorama). Map screen and menus only | Three.js |
| `png/33-full-base-open-world.png` | The whole base in the game's realistic v3 style, in the open world | Three.js + HUD |
| `png/35-rook-character.png` | Rook character model: hero, turnaround, before/after, game zoom | Three.js |
| `png/34-realism-sample.png` | Realism sample: PBR textures, HDRI, foliage cards, post chain | Three.js |
| `png/36-desktop-hud.png` | Desktop gameplay HUD: today's B13 capture with the shared mobile-plan additions outlined (Mobile plan) | Game capture + HUD |
| `png/37-iphone-hud.png` | iPhone gameplay HUD at true size, 852 × 393 pt (Mobile plan) | Game capture + HUD |
| `png/38-mobile-inventory.png` | Mobile inventory: tap-then-act, long-press drag (Mobile plan) | Menu |
| `png/39-mobile-crafting.png` | Mobile crafting: list, detail, hold to craft (Mobile plan) | Menu |
| `png/40-mobile-build.png` | Mobile base building: ghost, carousel, rotate and place (Mobile plan) | Game capture + HUD |
| `png/41-mobile-map.png` | Mobile world map: pinch, pan, pin card (Mobile plan) | SVG + menu |
| `png/42-mobile-settings.png` | Pause hub, touch-control settings, portrait rotate card (Mobile plan) | Game capture + menu |
| `png/43-touch-controls.png` | Touch control layout: zones, sizes, safe areas, gestures (Mobile plan) | Game capture + HUD |
| `png/audit/b13-*.png` | The B13 build on an emulated iPhone 13, before any mobile work (Mobile plan §1.3) | Game capture |
| `png/renders/*` | Raw render shots (`.jpg`, or `.png` when transparent) + `.json` screen anchors for overlays | Three.js |

## Re-rendering

This is **mockup tooling only, not game code**. The pieces:
The renderer lives in [`tools/mockups/`](../../tools/mockups/) (moved there in batch B01). It writes its images into this folder:
- `tools/mockups/src/three/kit.js`: procedural low-poly props, characters, terrain and lighting presets.
- `tools/mockups/src/three/shots.js`: the scene compositions.
- `tools/mockups/src/three/shotlist.json`: the list of shots to render.
- `tools/mockups/src/*.html`: the boards.

```bash
cd tools/mockups
npm install                 # installs three@0.186.1 (pinned)
node src/render.js          # all render shots at 2x, then all boards at 2x → png/
node src/render.js 1 07     # one board (and any shots whose name contains "07") at 1x
```

You need Node and Playwright with Chromium. WebGL runs headless through SwiftShader. The Outfit font is bundled under `src/fonts/` (SIL Open Font License).

## Texture credits

Mockup 34 uses CC0 textures and an HDRI from [Poly Haven](https://polyhaven.com): grass_ground, asphalt_02, brushed_concrete, chipped_concrete, brown_planks_05, weathered_plank_siding, grey_roof_tiles, bark_brown_02, rusty_metal, and kloofendal_48d_partly_cloudy_puresky. They aren't committed; run `npm run textures` in `tools/mockups/` to download them before rendering that shot.
