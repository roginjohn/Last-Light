# Store page draft (B60, O5)

Last Light 1.0 ships free on the web (O5). This is the copy for any store or portal page made later (itch.io, a game portal, Steam in P11), so the text and pictures are ready. The live version of it is the landing page, `public/about/index.html` (https://last-light-35i.pages.dev/about/).

## Title and short description
**Last Light**: Scavenge by day. Fortify by night. Keep the light on until the rescue comes.

*Short (under 140 characters):* A free open-world zombie survival game in your browser: scavenge by day, build walls, and hold them through the night.

## Long description
You are Rook, alone at a cabin on the edge of Pinewood after the end of the world. By day, search the town for food, parts and tools, and craft what you need. At dusk the radio tells you what's coming. At night, hold the walls you built while the horde goes for the weakest one.

Find Scout, the dog who'll guard your gate. Take in survivors and give them jobs. Restore trucks, boats and a trawler part by part. Bring the power grid back. Repair the relay masts, call for rescue and survive the Final Night, or play Endless and see how long you last.

- Two maps: Pinewood Hollow and Harbor City
- Campaign, Endless and Custom, on Easy, Normal or Hard
- Nine kinds of zombie, roaming hordes and Horde Tides
- Walls, gates, traps, power and floodlights; five base levels
- Scout, survivors and a wandering trader
- Vehicles and boats, fishing, farming, weather and hazards
- Keyboard and mouse, gamepad and touch; rebindable controls; accessibility options
- Works offline after the first visit; saves in your browser with export and import

## Details
| Field | Value |
|---|---|
| Price | Free |
| Platforms | Web browser (desktop, tablet, phone) |
| Genre and tags | Survival, zombies, base building, open world, crafting, top-down, singleplayer |
| Input | Keyboard and mouse, gamepad, touch |
| Languages | English |
| Content | Zombie violence and blood (adjustable or off, PIN lock available) |
| Requirements | A current browser with WebGL 2 |
| Play | https://last-light-35i.pages.dev |

## Media
- Screenshots (1600 × 900, JPEG): `public/about/shots/` (home-day, night-horde, build-mode, day-hud, harbor-city, pickup-truck), served at `https://last-light-35i.pages.dev/about/shots/<name>.jpg`. The cover is `night-horde.jpg`.
- Trailer clips: raw WebM captures of the same scenes from `npm run capture -- --clips <dir>` (not kept in the repo: they're large). They're raw material for a cut, at whatever frame rate the capture machine manages.
- Icons: `public/icon-512.png`, `public/icon-192.png`.

To refresh the pictures after a change: `npm run build && npm run capture`.
