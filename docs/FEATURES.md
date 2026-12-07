# Feature ledger (live status)

> The single source of truth for **feature status**. The plan for each feature is in [GAME_PLAN.md §19](GAME_PLAN.md#19-feature-ledger-nothing-dropped).
> Status values: `Planned` · `In progress` · `Done` · `Moved → Pxx` (never deleted). Updated at the end of every batch; `npm run ledger` copies the summary into the README.

| ID | Feature | Release | Batch | Status |
|---|---|---|---|---|
| F01 | Three.js engine core, loop, tiers, mockup-16 look; night light and atmosphere (moon key, rim light, flashlight beam, grading, mist, particles, sway, B66) | 1.0 | B01–B05, B66 | Done |
| F02 | Perspective/ortho camera, follow, zoom | 1.0 | B03 | Done |
| F03 | Rook controller (move, sprint, crouch, dodge, stamina) | 1.0 | B06 | Done |
| F04 | Segmented character animation (Rook, zombies, survivors, Scout; eat, drink and bandage clips, B63) | 1.0 | B07, B24 | Done |
| F05 | Melee combat, durability, feedback tiers | 1.0 | B08 | Done |
| F06 | Blood/gore setting, warning, parental lock | 1.0 | B08, B11 | Done |
| F07 | Zombie AI (BT + utility + flow fields), Walker and Runner | 1.0 | B09 | Done |
| F08 | Walls, breach, repair, first wave; death and backpack drop | 1.0 | B10 | Done |
| F09 | HUD (dark/light/auto/opacity), quick settings, pause | 1.0 | B11 | Done |
| F10 | Day/night phases | 1.0 | B12 | Done |
| F11 | Items, inventory, equipment, quickbar, stash (the selected item in Rook's hand, B63) | 1.0 | B13 | Done |
| F12 | Scavenging, tool tiers, drop tables, regrowth | 1.0 | B14 | Done |
| F13 | Noise and light systems, stealth, takedowns, flashlight | 1.0 | B15 | Done |
| F14 | Survival meters, graded consequences, infection (Hard) | 1.0 | B16 | Done |
| F15 | Building (grid, sockets, tiers, maze safety, defense rating) | 1.0 | B17 | Done |
| F16 | Crafting (tech tree, stations, atomic, queue) | 1.0 | B18 | Done |
| F17 | Night director, forecast, Big Nights, bell, breach cost | 1.0 | B19 | Done |
| F18 | Dawn report, XP, 4 skill trees, blueprints | 1.0 | B20 | Done |
| F19 | Save/load (versioned, atomic, backup, export; a newer build's save loads and saves back whole, B62) | 1.0 | B21 | Done |
| F20 | Tiles, streaming, seeded variation and validation | 1.0 | B22 | Done |
| F21 | Power (generator, solar, cables, budget, floodlights), traps, Brute | 1.0 | B23 | Done |
| F22 | Scout the dog | 1.0 | B24 | Done |
| F23 | Radio events | 1.0 | B25, B46 | Done |
| F24 | Water rendering, lake and river, swimming, depth bands | 1.0 | B26 | Done |
| F25 | Fishing (tension bar, quick-fish, river and lake species, smoker) | 1.0 | B27, B43 | Done |
| F26 | Farming (beds, 4 starter crops) | 1.0 | B28, B42 | Done |
| F27 | Audio system, adaptive music | 1.0 | B29 | Done |
| F28 | Roof cut-away, interiors, slice polish | 1.0 | B30 | Done (awaiting G3) |
| F29 | Full Pinewood Hollow, POIs, landmarks, danger rings (home lot on a bending street, visible map edges, B64) | 1.0 | B31, B64 | Done |
| F30 | Map screen (diorama style), fog of war, track-on-map | 1.0 | B32 | Done |
| F31 | Coast, marsh, Flooded Lowtown, islands, wrecks, the Drowned | 1.0 | B33 | Done |
| F32 | Garage, part-slot system, bicycle, pickup | 1.0 | B34 | Done |
| F33 | Driving model, fuel, motorbike, trailer, limited ramming | 1.0 | B35 | Done (awaiting the feel gate) |
| F34 | Dock, raft, rowboat, buoyancy | 1.0 | B36 | Done (awaiting the feel gate) |
| F35 | Motorboat, boat HUD, wreck salvage, lighthouse isle | 1.0 | B37 | Done |
| F36 | Outposts, fast travel, island outpost, siege simulation | 1.0 | B38 | Done |
| F37 | Relay masts, Final Night, rescue, Campaign/Endless/Custom | 1.0 | B39 | Done (awaiting G4) |
| F38 | Survivors (7 roles, needs, injuries, jobs) | 1.0 | B40 | Done |
| F39 | Wandering trader | 1.0 | B41 | Done |
| F40 | Full farming (fields, soil, compost, sprinkler, greenhouse winter, crows, trampling, 8 crops, oil press, biodiesel) | 1.0 | B42 | Done |
| F41 | Full fishing (all species, lures, traps, net, spear, junk and treasure, fish oil) | 1.0 | B43 | Done |
| F42 | Weather effects, forecast, lightning rod; fire spread, cold/heat, toxic zones and masks | 1.0 | B44 | Done |
| F43 | Crawler, Screamer, Bloater, horde boss, evolving zombies, roaming hordes | 1.0 | B45 | Done |
| F44 | **Rekindle the Grid** | 1.0 | B46 | Done |
| F45 | **Horde Tides** | 1.0 | B47 | Done |
| F46 | Signature sites, lock-and-key, safe rooms | 1.0 | B48 | Done |
| F47 | Shipyard, trawler, full boat upgrades; van, armored truck, vehicle customization | 1.0 | B49 | Done |
| F48 | Full weapon roster, throwables, mods, forge | 1.0 | B50 | Done |
| F49 | Base levels 1–5 visible upgrades, bunkhouse, second floor, decor, med station | 1.0 | B51 | Done |
| F50 | Harbor City (verticality, ziplines, smoke/fire), account-wide carry-over | 1.0 | B52 | Done |
| F51 | Journal and lore, daily and weekly challenges, cosmetics | 1.0 | B53 | Done |
| F52 | Photo mode | 1.0 | B54 | Done |
| F53 | Mobile touch controls, responsive HUD | 1.0 | M1, M2 (polish B55) | Done |
| F54 | Accessibility, rebinding, gamepad, subtitles, colorblind | 1.0 | B56 | Done |
| F55 | Balance, tuning tools, onboarding and tutorial (title screen, intro, three-day tutorial, hints and Field notes, B65) | 1.0 | B57, B59, B65 | Done |
| F56 | Performance tiers final, PWA/offline, browser matrix | 1.0 | B58 (flicker-free dynamic resolution B61) | Done |
| F57 | Release build, hosting, store page | 1.0 | B60 | Done (awaiting G6) |
| F58 | Seasons | Post | P01 | Planned |
| F59 | Hard mode, permadeath, weekly seeded runs, leaderboards | Post | P02 | Planned |
| F60 | Frostline Pass (warmth, Frostbitten, blizzards) | Post | P03 | Planned |
| F61 | Saltmarsh Bayou (rising water, stilt bases, marsh variant) | Post | P04 | Planned |
| F62 | Dust Basin (water scarcity, heat, Burrower, sandstorms) | Post | P05 | Planned |
| F63 | Co-op for 2 players (Jess) | Post | P06 | Planned |
| F64 | Island start (Custom option) | Post | P07 | Planned |
| F65 | Cloud saves | Post | P08 | Planned |
| F66 | Quarantine Zone, Island Chain maps | Post | P09 | Planned |
| F67 | Community seeds and map editor | Post | P10 | Planned |
| F68 | Desktop wrapper / Steam (if O5 = yes) | Post | P11 | Planned |
