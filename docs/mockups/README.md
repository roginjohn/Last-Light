# Last Light: mockups 05–12

These pre-production UI and gameplay mockups continue the existing deck (01–04). They follow the handoff's art direction: low-poly isometric diorama, flat-shaded facets with a light left face and a dark right face, the shared palette, and the Outfit font.

| File | Mockup |
|---|---|
| `png/05-world-map.png` | Open world, tile by tile |
| `png/06-exploration-hud.png` | Exploration HUD (day) |
| `png/07-build-mode.png` | Base building mode (dusk) |
| `png/08-inventory-crafting.png` | Inventory and crafting |
| `png/09-maps.png` | Multiple maps |
| `png/10-threats.png` | Zombies and environmental threats |
| `png/11-dawn-progression.png` | Dawn report and progression |
| `png/12-mobile.png` | Mobile / touch layout |

## Re-rendering

The mockups are plain HTML and SVG pages (`src/*.html`). They are drawn with a tiny isometric helper (`src/iso.js`). This is **mockup tooling only, not game code**.

```bash
cd docs/mockups/src
node render.js        # all pages at 2x → ../png/
node render.js 1 07   # one page at 1x
```

You need Node and Playwright with Chromium. The Outfit font is bundled under `src/fonts/` (SIL Open Font License).
