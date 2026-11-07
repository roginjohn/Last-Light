# Last Light: Open-World Zombie Survival (Browser)
## Game concept and development plan, draft for review

> **Status:** pre-production draft for review. No game code has been written.
> The numbers here (night counts, timers, map sizes, stats, costs and the schedule) are **placeholders** to be tuned, not commitments.
> This plan builds on the existing *Last Light handoff brief* and mockups 01–04. New mockups 05–12 are in [`docs/mockups/`](mockups/).

---

## 0. One-page summary

**Last Light** is a single-player zombie survival game that runs in the browser. It uses an isometric camera and a low-poly diorama look. You play **Rook**, a former power lineman. You keep a walled home alive night after night. During the day you explore a large, hand-dressed open world to scavenge, claim outposts, and repair the **relay masts** that will carry a rescue signal out of the region.

**What stays from the handoff**
- Rook, the compound with its 7 buildings, Walker, Runner and Brute, the art direction (low-poly diorama, palette, Outfit font, white pill HUD), and the camera and controls.
- The **Day → Dusk → Night → Dawn** loop and the "lose the generator and the lights go out" tension.

**What this plan adds (as requested)**
- A **large explorable world** built from diorama "tiles" that rise out of the fog as you explore them.
- **Deeper base building**, with tiers, power grids, traps, stations, customization and outposts.
- **Scavenging, crafting and survival meters** (food, water, plus one rule per map).
- **More zombie types and environmental hazards.**
- **Multiple maps** with different biomes. Each map adds one twist and keeps the same core loop.

**The goal changes slightly to suit an open world.** "Survive 30 nights" becomes "**restore the relay masts and hold out until rescue**." This ties exploration to Rook's lineman background, and each map gets a clear win condition. The night counter stays as pressure because hordes grow every night.

**Design pillars**
1. **Plan, don't grind.** You win with good walls, working lights and knowing when to run.
2. **Home is the heart.** Exploration always feeds back into the base, and nights pull you home.
3. **Readable danger.** Every zombie has a role and a counter. Noise and light are systems you can see.
4. **Cozy but tense.** The world is bright and toy-like by day and blue and floodlit by night, with no gore.
5. **Built for the browser.** It loads fast, runs on a laptop iGPU, plays on a phone, and saves locally.

---

## 1. Core loop and session structure

| Phase | Default length* | What you do | What it feeds |
|---|---|---|---|
| **Day: Scavenge** | ~7 min | Leave the walls, explore tiles, loot, fight small groups, fix masts, claim outposts | Resources, blueprints, map progress |
| **Dusk: Build** | ~1.5 min (slow-mo build time) | Spend loot on walls, traps, lights and crops. Read the horde forecast | Defense rating |
| **Night: Defend** | ~4–5 min, 2–3 waves | Hold the weakest wall, repair, manage fuel and power | XP, survival |
| **Dawn: Recover** | ~30 s + report screen | Heal, see losses, spend skill points, unlock tools | Progression |

\*One cycle is about **13–15 min** in the open world. The handoff's 8–10 min remains a "short day" setting.

**Meta structure per map**
- **Campaign (default):** restore *N* relay masts (5 on Pinewood Hollow), then survive the **Final Night** for rescue. A good run takes about **20–30 in-game nights**. Every 7th night is a **Big Night** with a horde boss.
- **Endless:** no rescue. Hordes keep scaling. The score is nights survived.
- **Custom:** sliders for day length, horde size, loot scarcity, permadeath and so on.

**If you are away at night:** you *may* stay out after dark. It is risky because hordes roam, sight is short and Runners are faster. Your base then defends itself with its walls, traps, powered lights and (later) survivors. The result is resolved by a **simplified siege simulation**, so you come back to a base report with the damage and losses. This keeps the open world free without removing the defense game.

---

## 2. Open world design

> Mockup **05 · World map**: ![World map](mockups/png/05-world-map.png)

### 2.1 Tile-based world ("the diorama grid")
- The world is a grid of **square tiles** (placeholder: **48 × 48 m**). Each tile is built from a **tile kit**: a hand-designed layout with seeded variations in props, loot and decay.
- **Pinewood Hollow** is about **12 × 12 tiles (~0.33 km²)**, roughly 15–20 minutes to walk end to end. That is large enough to feel open and small enough for a browser.
- **Fog of war:** an unexplored tile is a dashed outline. When you enter it, the tile **rises into place** as a diorama block. This is the signature reveal and matches the floating-island art direction.
- On the world map, explored tiles are drawn as separate floating islands, as in mockup 05. In play the ground is continuous and seamless.

### 2.2 Region layout rules
- **Danger rings:** loot quality and zombie density rise with distance from home (ring 0 is home, ring 3 is the map edge and quarantine zones).
- **Landmarks** are visible from far away (masts, water tower, hospital) so you can find your way without the minimap.
- **Roads** connect points of interest. They are fast but loud with traffic wrecks and roaming hordes. Woods are slow but quiet.
- **Tile types (Pinewood):** home, farmland, forest, lake, small town, highway, gas stop, clinic or quarantine (danger), quarry, campground, relay-mast site, plus 1–2 special tiles.

### 2.3 Points of interest (POIs)
| POI | Loot focus | Hazard | Notes |
|---|---|---|---|
| Houses / cabins | Food, cloth, basic tools | Crawlers in rooms | Most common. Crowbar opens locked drawers |
| Hardware store | Nails, wire, fuses, blueprints | Alarm (noise trap) | Key for mast repairs |
| Gas stop | Fuel, batteries | Car alarms, fire | Fuel is the night economy |
| Farm | Seeds, food, livestock feed | Open fields mean you get spotted | Seeds unlock crops at home |
| Clinic (danger) | Medicine, rare blueprints | Dense horde, Bloaters | Endgame-level loot |
| Relay mast site | Mast parts | Guarded, and repairing is very loud | The campaign objective |
| Outpost spots | — | — | Claimable mini-bases (see 3.4) |

### 2.4 Traversal
- On foot, with sprint and dodge limited by stamina. **Bicycle** early (fast and quiet). **Pickup truck** mid-game (needs fuel, loud, carries 24 slots). Boats and ziplines appear on the maps that use them.
- **Fast travel** only between your base and claimed outposts, and only by day.
- Camera: a fixed isometric 3/4 view. **Zoomed in** while exploring (mockup 06). **Zoomed out** while building or defending, so the whole compound fits on screen.

---

## 3. Base building

> Mockup **07 · Build mode**: ![Build mode](mockups/png/07-build-mode.png)

### 3.1 How placement works
- A **1 m build grid** with **2 m wall segments**. Pieces snap to each other and to terrain.
- Press **B** for build mode. The game slows time during the day and stops at dusk. **R** rotates, **Shift** chains pieces, **X** demolishes for a 50% refund, **F** repairs.
- Ghost pieces show whether they are valid, their cost, and their power and light coverage. A **defense rating** and **weakest wall** readout tell you where the next horde will hit.

### 3.2 Build categories
| Category | Examples | Notes |
|---|---|---|
| **Walls** | Wood barricade → scrap wall → concrete → reinforced; firing slits; spiked walls; wall walks | Tiers have more HP and cost more. Brutes target gates and weak segments |
| **Gates** | Wood gate, sliding scrap gate, double gate | Gates are always the preferred target, the "weak point" |
| **Traps** | Spike strip, tripwire can-alarm, barbed wire, fire trench, electric fence (powered) | Traps are the counter to Brutes. They wear out and need rearming |
| **Light & power** | Generator (fuel), solar panel, battery bank, floodlights, cables | Rook's specialty. Light slows and reveals zombies. Power has a load budget |
| **Food & water** | Garden beds, greenhouse, rain collector, water filter, smoker | Lets you rely less on scavenging over time |
| **Stations** | Workbench I–III, kitchen, med station, forge, **radio bench** | They gate recipes and base level |
| **Storage** | Crates, lockers, fuel drums | The home stash is shared with outposts by radio (later) |
| **Decor** | Paint, flags, signs, furniture, lights | Cosmetic. Some decor gives small "morale" rested bonuses |

### 3.3 Base levels
The **safehouse level (1–5)** unlocks building tiers and the base's footprint. Each level needs a station and a resource bundle. For example, **level 4 needs a radio bench** (mockup 11). Expanding the walls is a deliberate choice: more space means more wall to defend.

### 3.4 Outposts (multiple bases, kept small)
- Claim **outpost spots** in the world, such as a cabin, a gas stop roof or a farmhouse. Outposts give you a **bed** (save and skip the night), a **small stash**, **fast travel**, and a **4-piece wall budget**.
- Outposts are **not defended at night** unless you are there. Your main home stays the heart of the game. This keeps the "home is the heart" pillar and avoids splitting your defenses.

---

## 4. Scavenging and resources

| Resource | Main sources | Main uses |
|---|---|---|
| **Scrap** | Cars, machinery, fences | Walls, traps, weapons, repairs |
| **Wood** | Trees (axe), furniture, pallets | Early walls, fuel for fire, arrows |
| **Nails / wire / cloth / tape** | Houses, hardware | The "glue" for most recipes |
| **Fuel** | Gas stops, cars (siphon) | Generator (night power), vehicles, molotovs |
| **Food** | Houses, crops, fishing, hunting | Hunger meter, healing over time |
| **Water** | Rain, lake (needs filtering), bottles | Thirst meter, crops |
| **Medicine** | Clinic, med kits | Healing, curing infection |
| **Electronics / fuses / batteries** | Shops, cars, masts | Power, lights, **relay repairs** |
| **Blueprints** | Rare containers, horde bosses, mast sites | Unlock recipes and build tiers |

**Rules**
- **Backpack slots** (12 to start, mockup 08) limit each trip. Stacking is per item type. Bags, vehicles and skills add capacity.
- **Looting makes noise.** Prying, breaking glass and siphoning each have a noise cost and a duration (the hold-to-interact ring in mockup 06).
- **Containers restock slowly.** Each tile has a "picked clean" percentage, which pushes you outward over time.
- **Day-one tension:** walls need scrap, the generator needs fuel, and you need food and water. You can't carry everything, so every trip is a choice.

---

## 5. Survival mechanics

| Meter | Drains from | Restored by | If empty |
|---|---|---|---|
| **Health** | Hits, falls, fire, toxins | Food over time, bandages, sleeping | Death (campaign: lose items in your pack, wake at home; permadeath is optional) |
| **Stamina** | Sprint, swings, dodges | Resting, food | Can't sprint or dodge, slower swings |
| **Food** | Time and exertion | Eating | Stamina regen stops, then health drains |
| **Water** | Time (faster in heat) | Drinking | Same as above, but faster |
| **Map rule** | Cold, heat, wetness, toxins | Fire, clothes, shade, masks | Varies by map (see §9) |

- **Infection (optional, Hard setting):** some bites can infect you. Medicine cures it, and the timer is readable.
- **Noise** is a world system, not a meter. Every action emits a noise radius (the dashed ring in mockup 06). Zombies inside it investigate, and big noises pull roaming hordes.
- **Light** is gameplay. Lit areas slow zombies and reveal Crawlers. The flashlight uses batteries, and floodlights use generator power.

---

## 6. Combat and weapons

**Feel:** weighty and readable. Combat is not a twitch shooter. Melee uses swing arcs with stamina costs. Dodge (Space) has short invulnerability frames. Hits have hit-stop, knockback and damage numbers (mockup 03).

| Class | Examples | Noise | Notes |
|---|---|---|---|
| Melee: blunt | Crowbar (pries loot), bat, spiked bat, sledgehammer | Low | Knockback. Good against Frostbitten |
| Melee: edged | Machete, fire axe | Low | Higher damage. The axe also chops trees |
| Ranged: quiet | Slingshot, bow, crossbow | Very low | Arrows can be recovered and crafted. The stealth option |
| Ranged: loud | Pistol, shotgun, rifle | **High** | Strong but rare ammo. Firing calls hordes |
| Throwables | Bottle (distraction), firecracker lure, molotov, pipe bomb | Varies | Crowd control and luring |
| Tools | Flashlight (slows zombies), floodlight, shove | — | The "light" side of combat |

- **Durability** wears down weapons. You repair them at the workbench or tape them up in the field.
- **Mods** (later): grip tape (less stamina), nails (bleed), scope, silencer (crafted, short-lived).

---

## 7. Zombies, hordes and AI

> Mockup **10 · Threats**: ![Threats](mockups/png/10-threats.png)

| Type | Threat | Role | Counter |
|---|---|---|---|
| Walker | ●○○ | Crowds that lean on walls | Any melee, good walls |
| Runner | ●●○ | Rush gaps and flank you on runs | Close gaps, spike traps |
| Brute | ●●● | Smash gates | Traps, fire, range |
| Crawler *(new)* | ●○○ | Ambush under cars and in grass | Flashlight, check corners |
| Screamer *(new)* | ●●○ | Its shriek calls zombies within 100 m | Kill it quietly and fast |
| Bloater *(new)* | ●●○ | Bursts into a toxic cloud | Ranged attacks, thrown bottles |
| Map variants | ●●○ | Frostbitten, Mudlurker, Burrower and others | Map-specific |
| Horde boss | ●●● | Leads Big Nights and drops a blueprint | Prepared defenses |

**AI approach**
- **Sensing:** sight cones (shorter at night, in fog and in tall grass), hearing (noise events), and light (zombies avoid it and are slowed by it).
- **States:** idle/wander → investigate (noise) → chase → attack structure. Runners prefer gaps, Brutes prefer gates, Walkers go for the nearest wall.
- **Hordes** are map-level entities that drift between tiles toward noise and toward your base at night. They show on the map once spotted, for example from the watchtower.
- **Night director:** a wave planner builds each night from the night number, your defense rating, recent noise and map modifiers. It **targets the weakest wall** and forecasts this at dusk ("heavy, from the east" in mockup 07). It also guarantees calm moments between waves for repairs.

**Environmental threats:** storms (lightning knocks out floodlights and masks footsteps), fog, cold, heat, fire spreading through wood walls and dry grass, and toxic zones (need a mask, hold the best loot).

---

## 8. Crafting and progression

> Mockups **08 · Inventory and crafting** and **11 · Dawn and progression**:
> ![Inventory](mockups/png/08-inventory-crafting.png)
> ![Dawn](mockups/png/11-dawn-progression.png)

### 8.1 Crafting
- **Recipes are tied to stations:** by hand → Workbench I/II/III → kitchen, med station, forge, radio bench.
- **Clear ingredient states:** have/need counts, missing parts highlighted in red, and **"Track on map"**, which marks likely loot spots for a missing part.
- **Craft times** are short (seconds) and can run while you move at base. Field crafting is limited to "by hand" recipes.

### 8.2 Progression layers
1. **Character XP → skill points.** There are 4 trees: **Scavenger, Fighter, Engineer** (Rook's specialty, with an early bonus), and **Survivor**. Each has 4–6 nodes, and every node is a meaningful perk rather than a +2%.
2. **Blueprints** unlock recipes and build tiers. They come from exploration, mast sites and horde bosses.
3. **Base level** (1–5) unlocks building tiers, the footprint and a second generator.
4. **Map progress** comes from relay masts and the rescue signal percentage.
5. **Account-wide (cross-map):** skills and known blueprints carry over to new maps. Bases, loot and map progress stay with their map. Cosmetic decor unlocks from achievements.

### 8.3 Difficulty curve
- Horde size and mix scale with the **night number** and the **ring distance** you have explored, not with your level. This avoids "levelling makes the world harder" frustration.
- Big Night every 7th night. Weather events start on night 4 or later.

---

## 9. Multiple maps

> Mockup **09 · Maps**: ![Maps](mockups/png/09-maps.png)

Every map keeps the **same loop**. It changes **one survival rule**, adds **one signature zombie and one hazard**, and comes with **its own tile kit**.

| Map | Biome | Twist (one rule) | Signature threat | Home spot | Difficulty |
|---|---|---|---|---|---|
| **Pinewood Hollow** | Countryside, lake, farms, small town | Farming and relay masts (baseline) | Brute · thunderstorms | Lakeside homestead (the existing compound) | Starter |
| **Harbor City** | Dense downtown, docks | **Verticality**: rooftop bases, ziplines, interior floors | Screamer · smoke and fire | A rooftop garden on an office block | ●●●○ |
| **Frostline Pass** | Mountains, ski town, frozen lakes | **Warmth meter**: fires, clothing layers, blizzards | Frostbitten · whiteouts | Ranger station | ●●●○ |
| **Saltmarsh Bayou** | Wetlands, stilt villages | **Rising water**: boats, stilt building, tides flood the low tiles | Bloater · thick fog | Stilt house | ●●○○ |
| **Dust Basin** | Desert, old highway, mesas | **Water scarcity and heat**: travel at night, solar power | Burrower · sandstorms | Motel and gas stop | ●●●● |

**Why this structure scales:** a new map is mostly a **tile kit + one rule module + one zombie variant + a mast or objective layout**. The engine, systems and UI are shared. That makes maps realistic as content updates.

**Future expansion ideas** (not committed):
- **Quarantine Zone** (lab complex, toxic interiors, endgame map) and an **Island Chain** (boats only).
- **Community seeds** and a **map editor** (tile kits are already data-driven).
- **Co-op outposts** for 2–4 players (see §10.8). **Survivor NPCs** to recruit, who staff posts and defend while you are away.
- Seasonal events and daily seeded challenge runs with leaderboards.

---

## 10. Technical architecture (browser)

### 10.1 Recommended stack
| Concern | Choice | Why |
|---|---|---|
| Language and build | **TypeScript + Vite** | Fast dev loop, tree-shaking, code-split per map |
| Rendering | **Three.js (WebGL2)**, orthographic iso camera | The low-poly flat-shaded art needs no textures. We get dynamic night lighting and zoom for free. WebGPU renderer is an opt-in later |
| Assets | **Blender → glTF (.glb)** with **vertex colours only**, **meshopt** compression | Tiny downloads, palette-exact colours, no texture memory |
| Simulation | **ECS (bitECS)**, fixed **20 Hz** sim tick, render interpolated at display rate | Hundreds of zombies on typed arrays, deterministic-ish, ready for multiplayer later |
| Heavy work | **Web Workers**: pathfinding / flow fields, tile generation, siege simulation | Keeps the main thread free for rendering and input |
| UI | **DOM overlay (Preact + CSS)** above the canvas | Crisp text, accessibility, fast to iterate. Matches the pill HUD |
| Audio | **Web Audio** (Howler.js), positional | Separate from the gameplay noise system |
| Saves | **IndexedDB** (via `idb`), versioned schema, autosave at dawn; export/import file | Works offline. `navigator.storage.persist()` guards against eviction |
| Offline / install | **PWA** (service worker, manifest) | Install to home screen, plays offline |
| Tests | **Vitest** (sim logic), **Playwright** (smoke tests and perf scenes in CI) | Catch balance and perf regressions early |

*Alternative considered:* a 2D engine (Phaser/Pixi) with **pre-rendered isometric sprites** from the same 3D models. It is cheaper on very low-end devices but loses dynamic lighting, smooth zoom and fast asset iteration. We recommend 3D and keep sprite baking as a fallback quality tier if needed.

### 10.2 High-level architecture

```mermaid
flowchart LR
  subgraph Main["Main thread"]
    Input[Input: keyboard, mouse, touch, gamepad] --> Sim
    Sim["Simulation (ECS, 20 Hz)<br/>movement · combat · survival · building · noise and light grid"] --> Bridge[Render bridge<br/>interpolation]
    Bridge --> R["Three.js renderer<br/>instanced meshes · lights · fog-of-war"]
    Sim --> Store[UI store] --> UI["DOM HUD (Preact)"]
    Sim --> Audio[Web Audio]
  end
  subgraph Workers["Web Workers"]
    Path[Flow fields and nav grid]
    Stream[Tile loader / decoder]
    Siege[Away-from-base siege sim]
  end
  Sim <--> Path
  Stream --> Sim
  Stream --> R
  Sim <--> Siege
  Sim <--> Save[(IndexedDB saves)]
  CDN[(Static CDN: core bundle + per-map packs)] --> Stream
```

### 10.3 World streaming
- **Active ring:** the 3 × 3 tiles around the player are fully loaded and simulated.
- **Near ring:** 5 × 5. Geometry is loaded, and zombies are on a simplified tick (flow field only, 5 Hz).
- **Far:** tiles are data only. Hordes are abstract entities moving on the tile graph. The home base is always simulated at a low rate.
- Each tile's static geometry is **merged into a few draw calls**. Props and foliage use **instancing**. Tiles are recycled through an object pool.

### 10.4 Rendering and performance
- **Zombies:** GPU-instanced segmented low-poly figures with **procedural limb animation in the vertex shader** (they are made of boxes, so we don't need skinned meshes). Target: **300+ on screen on desktop and 120 on mobile**.
- **Night:** a blue ambient light plus a capped set of dynamic lights (around 8 floodlights plus the flashlight). Light cones are additive meshes. **No real-time shadows on low tier.** Blob shadows are used under characters.
- **Fog of war and the tile-rise effect** are done with a vertex shader offset and a dither fade.
- **Quality tiers** are chosen automatically from a quick GPU benchmark and the frame-time history: render scale, light count, view distance, foliage density.

| Budget (placeholder) | Desktop (iGPU laptop) | Mid-range phone |
|---|---|---|
| Frame rate | 60 fps | 30 fps |
| Draw calls | < 200 | < 100 |
| Triangles on screen | < 300k | < 120k |
| JS heap | < 400 MB | < 250 MB |
| First load (core + Pinewood) | < 15 MB, playable in < 10 s on broadband | same |
| Each extra map pack | 5–10 MB, lazy-loaded | same |

### 10.5 Simulation details
- **Movement and collision:** no physics engine. We use grid-based collision (circles against AABBs and the build grid), which is cheap and predictable.
- **Pathfinding:** a 1 m nav grid per tile, **flow fields** toward shared targets (the player, noise events, the base's weakest wall), and A* for one-off paths. Placing a building triggers an incremental rebuild in a worker.
- **Noise and light grids:** low-resolution per-tile grids, updated each tick, that the AI reads directly.
- **Data-driven content:** items, recipes, buildings, zombies, tile kits and maps are JSON/TS data with schema validation. This is what enables new maps and, later, mods.

### 10.6 Saves
- There are save slots per map and an account profile (skills, blueprints, cosmetics).
- Autosave at dawn and when the tab closes (`visibilitychange`). Versioned migrations keep old saves loading.
- **Export/import a save file** guards against browser storage being cleared. Optional cloud saves are planned after launch.

### 10.7 Input and accessibility
- Keyboard and mouse (primary), **touch** (mockup 12), and gamepad through the Gamepad API.
- Rebindable keys, colorblind-safe threat cues (shape + icon + color), text scaling, reduced motion and reduced flashing, subtitles for audio cues ("Screamer to the north"), and pause anywhere outside nights. Night pause is an option.

### 10.8 Ready for multiplayer later (not in v1)
The simulation is kept **separate from rendering** and driven by **commands** (move, attack, build). That makes it possible to later run the same sim **authoritatively on a Node server** (for example Colyseus) for 2–4 player co-op, without rewriting gameplay.

### 10.9 Deployment
Static hosting on a CDN serves the core bundle and the per-map packs with immutable hashed assets. Channels: our own site, itch.io, and web game portals. A desktop wrapper (Tauri or Electron) is possible for Steam later.

---

## 11. UI/UX and visual direction

> Mockups **06 · Exploration HUD** and **12 · Mobile**:
> ![HUD](mockups/png/06-exploration-hud.png)
> ![Mobile](mockups/png/12-mobile.png)

**Visual direction (from the handoff, unchanged)**
- Low-poly flat-shaded facets: a lighter left face and a darker right face. No outlines, textures or gradients on models.
- Bright daylight. Night uses the same models under a `#1E2A4A` overlay at about 30%, with warm `#F7D46A` floodlight cones.
- The palette, **Outfit** typography, the orange accent used sparingly (primary button, key highlights, underline bars), and stylized non-gory zombies.
- Each map gets **one accent biome palette** (snow, sand, swamp, city concrete) on top of the shared UI palette.

**HUD layout (desktop)**
| Corner | Content |
|---|---|
| Top-left | Rook portrait, health and stamina, and below it food, water and pack slots |
| Top-centre | Day/night clock with a phase bar ("Dusk in 03:12") or the wave status at night |
| Top-right | Minimap (compass, home marker, known hordes) and an objective tracker under it |
| Left | Pickup feed and noise meter |
| Bottom-left | Active weapon with durability, and quickbar 1–5 |
| Bottom-centre | Key resources (scrap, wood, fuel) |
| Bottom-right | Action buttons (Attack in orange, Dodge, Sprint, and context buttons like Repair) |
| In-world | Hold-to-interact rings, loot sparkles, zombie "?" (heard you) and "!" (spotted you) markers |

**UX principles**
- **Show threats, not numbers.** Use the weakest-wall highlight, the horde forecast and noise rings.
- **One-tap context actions** (pry, repair, build) appear only when they apply. This is essential on mobile.
- **Menus don't pause the world by day** (Tab inventory stays live). This keeps tension, and the setting can be changed.
- **Dawn report** closes every cycle with a clear summary and next steps (mockup 11).

**Mockup index:** 01–04 are from the existing deck (character, compound, night gameplay, loop). The new ones are below. Sources and the render script are in [`docs/mockups/`](mockups/).

| # | Mockup | Shows |
|---|---|---|
| 05 | World map | Tile-based open world, fog, POIs, masts, roaming horde |
| 06 | Exploration HUD | Daytime scavenging, survival meters, noise ring, loot prompt, objectives |
| 07 | Build mode | Grid, ghost placement, power cables, light coverage, build menu, item details |
| 08 | Inventory and crafting | Equipment, 12-slot backpack, stash, station-gated recipes, missing parts |
| 09 | Multiple maps | Five map concepts with twist, threat and difficulty |
| 10 | Threats | Eight zombie types with counters, six environmental hazards |
| 11 | Dawn and progression | Night report, XP, four skill trees, unlocks and goals |
| 12 | Mobile | Landscape touch layout: stick, actions, context prompts |

---

## 12. Development roadmap

*Assumes a small team (about 2 developers, 1 artist, part-time audio and design). The durations are rough estimates to discuss, not commitments.*

| Phase | Duration | Deliverables | Exit criteria |
|---|---|---|---|
| **0. Pre-production** (now) | 2–3 wks | This plan, mockups, art-kit test (3 tiles in Blender), tech spike (Three.js + instanced zombies + a 3×3 tile stream) | Concept approved. 300 zombies at 60 fps on a reference laptop |
| **1. Graybox prototype** | 6–8 wks | Movement, melee, dodge, walls and repair, 1 night with 2 waves, noise and light, 9 graybox tiles, a basic save | **"Is it fun?" playtest.** We go ahead only if the loop holds up |
| **2. Vertical slice** | 8–10 wks | The home compound in final art, 1 town tile and 1 forest tile, building v1, crafting v1, first relay mast, HUD per the mockups, audio pass | A 30-minute slice that looks and plays like the final game |
| **3. Alpha: Pinewood Hollow complete** | ~12 wks | All 144 tiles, all base systems, 6 zombie types, weather, progression, outposts, touch controls, PWA | A full campaign is playable from start to finish |
| **4. Beta** | ~8 wks | **Harbor City** (map 2), balancing, perf tiers, accessibility, external playtests, bug bash | Meets the perf budgets on target devices. Crash-free sessions above 99% |
| **5. Launch 1.0** | — | 2 maps, Campaign, Endless, Custom | — |
| **Post-launch** | Every ~3 months | Frostline Pass → Saltmarsh Bayou → Dust Basin, then co-op research | — |

Total to 1.0 is **about 10–12 months** with the assumed team. The biggest lever on that is the open-world scope (§13).

---

## 13. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| **Scope:** the handoff was a "small base-defense game", and this adds an open world and several maps | High | Ship **one map first**. Maps share 90% of systems. Every system must pass the graybox fun test |
| Exploration weakens the base-defense tension | Med | Night always pulls you home, the siege sim runs while you are away, and the best loot is a day trip, not a week away |
| Browser performance with hordes | High | Instancing, shader animation, AI LOD, worker pathfinding. A perf scene in CI from phase 0 |
| Mobile Safari memory limits and tab kills | Med | Strict heap budget, small vertex-colored assets, frequent autosave |
| Save loss (cleared storage) | Med | Persisted storage, export/import, cloud saves after launch |
| Art throughput for many tile kits | Med | A modular prop kit plus seeded variation. Tiles are assembled from parts, not modelled one by one |
| Too many meters overwhelm players | Low–Med | Just food and water plus one map rule. Generous drain rates. Tutorialised on Pinewood |

---

## 14. Decisions needed from you (review checklist)

1. **Goal structure:** do we switch to "restore the relay masts, then survive the Final Night" (recommended), or keep a fixed "survive 30 nights"?
2. **Bases:** one main home plus light outposts (recommended), or several full bases to defend?
3. **Leaving home at night:** allowed, with an automatic siege simulation (recommended)?
4. **Survival meters:** is food and water plus one rule per map the right depth, or do you want lighter (none) or heavier (sleep, infection by default)?
5. **Death:** lose your pack and wake at home (recommended default), with permadeath as an option?
6. **Maps at launch:** Pinewood Hollow plus Harbor City (recommended)? Is the order of later maps right?
7. **Rendering approach:** 3D low-poly with Three.js (recommended), or 2D pre-rendered sprites?
8. **Multiplayer:** single-player at 1.0 with an architecture ready for co-op later (recommended)?
9. **Platforms and business model:** web-only or also Steam? Free, premium, or portal ads? This affects the save, cloud and account plans.
10. **Team and timeline:** does the assumed team and the 10–12 month horizon match reality?

Once these are answered, the next step is **Phase 0**: the art-kit test and the tech spike. No production code will be written until the plan is approved.
