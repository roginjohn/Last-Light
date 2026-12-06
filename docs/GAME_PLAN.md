# Last Light: Final Game Plan

> **Status: ✅ APPROVED (2026-11-08).** Changes to this document need your approval. Development proceeds batch by batch per BUILD_PLAN.md.
> This document consolidates everything agreed across planning rounds v1–v5 (the full history is in [`archive/GAME_PLAN_v1-v5.md`](archive/GAME_PLAN_v1-v5.md)).
> Companion documents: **[BUILD_PLAN.md](BUILD_PLAN.md)** (how it's built) and **[RESOURCES.md](RESOURCES.md)** (tools, services, and what's needed from you).
> All numbers (timers, sizes, stats, costs) are **starting values to be tuned in play**, not promises.

**Contents:** §0 Summary · §1 Decisions · §2 Core loop · §3 Modes · §4 World · §5 Rook and survival · §6 Combat · §7 Zombies and AI · §8 Base · §9 Scavenging and inventory · §10 Crafting and progression · §11 Farming · §12 Fishing · §13 Vehicles · §14 Boats · §15 Unique features · §16 Living-world systems · §17 Maps · §18 Visuals, camera, UI, audio · §19 Feature ledger · §20 Release scope · §21 Definition of a complete game · §22 Mockup index

---

## 0. Summary

**Last Light** is a single-player, browser-based, open-world zombie survival game built in **Three.js**. You play **Rook**, a former power lineman. By day you explore a large, continuous world to scavenge, farm, fish, drive and sail. At dusk you build. At night you defend a walled home that grows from a cabin into a compound. Across each map you repair **relay masts** to send a rescue signal, and you survive the **Final Night** to win.

**Design pillars**
1. **Plan, don't grind.** You win with walls, light, preparation and knowing when to run.
2. **Home is the heart.** Every system feeds the base, and every night pulls you home.
3. **Readable danger.** Every threat has a role and a counter. Noise and light are systems you can see.
4. **Grounded but warm.** The world is weathered and dangerous, and home is the warm light. Kills show blood (adjustable), but there is no dismemberment.
5. **Built for the browser.** It loads fast, scales down to modest hardware, and saves locally.

**What we won't add** (guardrails; these would make it a different game):
- PvP base raiding.
- Energy timers, pay-to-skip, or real-money shortcuts.
- A big cutscene-driven campaign.
- More survival meters (sleep, sanity, disease as a meter) on top of food and water.

---

## 1. Decisions

### 1.1 Decided
| # | Decision | Source |
|---|---|---|
| D1 | **Visual style = mockup 16 (v3)**, characters included. Mockups 34 (heavier realism) and 35 (detailed Rook) were explored and **not chosen** | your call |
| D2 | **Continuous open world** in play. The floating-island diorama look is **only** for the map screen and menus | your call |
| D3 | **Blood on kills.** Setting: Off / Low / Full (default Full), first-launch content warning, parental lock, no dismemberment | your call |
| D4 | **Dark HUD by default**, with a Light theme, an "auto" option (light by day, dark at night) and an opacity slider | your call |
| D5 | **Slight-perspective camera** by default, with an orthographic option in settings. *Amended 2026-11-08 (mobile plan Q2): the camera can be turned, snapping to 45° steps by default (free turning in settings), on desktop and touch* | your call |
| D6 | **The water layout** for Pinewood Hollow is approved | your call |
| D7 | **The vehicle roster** (bicycle, motorbike, pickup, van, armored truck) is approved. **Ramming stays limited** | your call |
| D8 | **Fishing** uses one tension bar with per-fish behavior, plus a one-button quick-fish option | your call (on my recommendation) |
| D9 | **Rekindle the Grid** and **Horde Tides** are both kept | your call |
| D10 | **Claude builds it** in batches with review gates | your call |
| D11 | **Three.js**, a browser-first build, modular code, and a clean repo maintained after every batch | your call |

### 1.2 Adopted defaults (confirmed by plan approval, 2026-11-08)
| # | Default |
|---|---|
| A1 | The goal is **repair relay masts, then survive the Final Night** (not a fixed "30 nights") |
| A2 | **One main home** plus small outposts (not several full bases) |
| A3 | You may **stay out at night**; the home defends itself through the **siege simulation** |
| A4 | **Survival depth:** food and water, plus one map-specific rule |
| A5 | **Death:** your backpack drops where you fell and you wake at home. Permadeath only in Hard mode |
| A6 | **Launch maps:** Pinewood Hollow and Harbor City |
| A7 | **Single-player at 1.0**, with the architecture ready for co-op |
| A8 | **Survivor cap of 4**, set by beds |
| A9 | **Co-op stays post-launch** |

### 1.3 Still open (needed from you; see RESOURCES.md §6)
- **O1. Island:** main home on land, plus one 12 × 12 m island outpost (recommended). Please confirm.
- ~~O2. Hosting~~ → **decided: Cloudflare Pages** (Git integration, private repo). Production = `main`, a preview URL per pull request (RESOURCES.md §4).
- **O3. Lowest supported device:** decided at gate G0 after you test on your own hardware.
- ~~O4. Names~~ → **decided (B60): Scout** (dog), **Mack** (trader) and **Jess** (co-op partner) are the final names.
- ~~O5. Platforms and business model~~ → **decided (B60): free, web only** at https://last-light-35i.pages.dev, with a landing page at `/about/` and a store-page draft (`docs/STORE_PAGE.md`). No accounts on stores or portals; Steam stays P11.
- ~~O6. Music source~~ → **decided (B60): the CC0 tracks** from OpenGameArt are the 1.0 music (CREDITS.md).

---

## 2. Core loop and how systems connect

| Phase | Default length | What you do | What it feeds |
|---|---|---|---|
| **Day: Scavenge** | ~7 min | Explore, loot, gather, farm, fish, drive or sail, repair masts and the grid, answer radio events. Stations work while you're away | Resources, blueprints, progress |
| **Dusk: Build** | ~1.5 min (time slows in build mode) | Read the **horde forecast**, then build and repair walls, traps, lights and crops | Defense rating |
| **Night: Defend** | ~4–5 min, 2–3 waves | Hold the weakest wall, repair, manage fuel and power, **ring the bell** for an early wave | XP, survival |
| **Dawn: Recover** | ~30 s + a report | Heal, see losses, spend skill points, collect from survivors and stations | Progression |

One cycle is about 13–15 minutes. A "short day" setting gives about 8–10 minutes.

**Pacing rules**
- Difficulty is a **sawtooth**, not a ramp. Every 7th night is a **Big Night** with a horde boss.
- Special zombies are **telegraphed** a wave ahead.
- A **breach costs twice:** it damages stations and crops and lowers the dawn bonus.

```mermaid
flowchart LR
  subgraph Day
    Explore[Explore / scavenge] --> Res[Resources & parts]
    Farm[Farming] --> Food
    Fish[Fishing] --> Food
    Radio[Radio events] --> Explore
    Trader --> Res
    Veh[Vehicles & boats] --> Explore
    Grid[Rekindle the Grid] --> Light[Lit zones · pumps · power]
  end
  Res --> Craft[Crafting / stations] --> Build[Base building]
  Food --> Survival[Survival meters]
  Build --> Night[Night defense]
  Light --> Night
  Tides[Horde Tides] --> Night
  Survivors --> Build
  Scout --> Night
  Night --> Dawn[Dawn report · XP · skills]
  Dawn --> Explore
  Weather -.affects.-> Farm & Fish & Night & Explore
  Masts[Relay masts] --> Win[Final Night → rescue]
```

---

## 3. Game modes and campaign
- **Campaign (default):** restore the map's relay masts (5 on Pinewood Hollow; one sits on the **lighthouse isle**, so a boat is required), then survive the **Final Night** to be rescued. That's about 20–30 in-game nights.
- **Endless:** no rescue. Hordes scale forever, and the score is nights survived. Seasons are on by default (post-launch).
- **Custom:** sliders for day length, horde size, scarcity, permadeath and more. An **island start** is added post-launch.
- **Hard mode + weekly seeded runs + leaderboards:** post-launch.
- **Siege simulation:** if you're away at night, the base defends itself and you get a damage report.

---

## 4. World

### 4.1 Structure
- **One continuous world per map,** built from **48 × 48 m tiles.** Pinewood Hollow is 12 × 12 tiles (**about 576 × 576 m**, 15–20 minutes to walk end to end).
- **Tile kits:** hand-designed layouts with **seeded variation,** validated before use (doors reachable, safe spawn, loot never inside walls).
- **Fog of war:** unexplored areas are hazy, and the map reveals as you explore.
- **Danger rings:** loot quality and zombie density rise with distance from home.
- **Navigation:** landmarks, light and roads guide the player. Roads are fast but loud; woods are slow but quiet.

### 4.2 Points of interest
- **Houses and cabins.**
- **Shops:** a hardware store and a gas stop.
- **Farmland and outdoors:** farms, a quarry and a campground.
- **Danger zones:** the clinic or quarantine zone, and toxic zones.
- **Objectives:** relay-mast sites and **substations** (§15).
- **Bases:** outpost spots.
- **Signature sites** (1–2 per map, for example the water treatment plant and the police station): interior-heavy, with a **lock-and-key route,** teach-then-test rooms and a safe room. Their reachability is validated automatically.
- **Roof and upper-floor cut-away** when Rook goes indoors.

### 4.3 Water (Pinewood Hollow)
| Water body | Role | Access |
|---|---|---|
| **Alder River** | Splits the map in two. Has fords, one working bridge and one broken bridge, and trout | Wade at fords, swim, raft, rowboat |
| **Mirror Lake** | Next to home. Calm, with an island cache and the island outpost | Any boat |
| **Gull Bay coast** | Docks, the **shipyard**, **offshore wrecks** and the **lighthouse isle (Relay Mast 4)** | Rowboat when calm, motorboat and up |
| **Reed marsh** | Shallow channels, fog, catfish, rare herbs and the Drowned | Raft or rowboat only |
| **Flooded Lowtown** | Rooftop and attic loot | Boat only |

**Rules**
- **Depth bands:** shallow means wading (slow and noisy). Swim-depth water means no weapons, a stamina drain, and a full pack slows you down. Deep water needs a boat.
- **Zombies can't cross deep water.** Rivers are walls, bridges are chokepoints, and anchoring offshore is a way to survive a night.
- **The Drowned** lurk in the shallows and under docks.
- **Weather:** storms are dangerous for small boats, and rain raises rivers so some fords close.

### 4.4 Traversal
- **On foot:** walk, sprint and dodge (stamina), crouch (half the noise).
- **Swimming** over short distances.
- **Vehicles** (§13) and **boats** (§14).
- **Ziplines** on Harbor City.
- **Fast travel** between owned outposts, by day only.

---

## 5. Rook, survival and stealth
| Meter | Drains from | Restored by | Consequence (graded) |
|---|---|---|---|
| Health | Hits, falls, fire, toxins, empty needs | Regen when fed and safe, bandages, sleep | **Death:** your backpack drops where you fell and you wake at home |
| Stamina | Sprint, swings, dodges | Rest, food | Can't sprint or dodge, slower swings |
| Food | Time, faster when active or cold | Eating (meals give buffs) | Warning at 25% → stamina regen stops → slow health loss |
| Water | Time, faster than food and faster in heat | Drinking | Same as food, but sooner |
| Map rule | Cold, heat, wetness, toxins | Fire, clothes, shade, masks | Warning → slow health loss |

- **Never instant death from a need.** There is always a visible warning first.
- **Infection** is a Hard-mode option: some bites infect you, medicine cures it, and the timer is visible.
- **Noise** is a world system: actions emit a radius, zombies investigate, and big noises pull hordes.
- **Light** is gameplay: lit areas slow and reveal zombies.
- **Stealth:** crouch, plus **silent takedowns** on zombies that haven't noticed you (not on Brutes). Rain also masks noise.

---

## 6. Combat and weapons
- **Feel:** weighty and readable. Swing arcs cost stamina, the dodge has short invulnerability frames, and **input buffering** is about 120 ms.

| Class | Examples | Notes |
|---|---|---|
| Blunt melee | Crowbar (also pries loot open), bat, spiked bat, sledgehammer | Knockback. Strong against armored zombies |
| Edged melee | Machete, fire axe (also chops trees) | Higher damage |
| Quiet ranged | Slingshot, bow, crossbow | Ammo can be recovered or crafted |
| Loud ranged | Pistol, shotgun, rifle | Rare ammo, and **firing calls hordes** |
| Throwables | Bottle (distraction), firecracker lure, molotov, pipe bomb | Crowd control and luring |
| Tools | Flashlight (slows zombies, uses batteries), shove | The "light" side of combat |

- **Durability and repair:** weapons wear down. Mods include grip tape, nails, a scope and a short-lived silencer.
- **Feedback tiers:** small, medium and large presets for screen shake, hit-stop and particles. The camera shakes, never Rook's body.
- **Accessibility:** reduce screen shake, reduce flashing, toggle damage numbers.
- **Blood:** sprays and pools on kills, which fade over time (D3).

---

## 7. Zombies, AI and hordes
| Type | Threat | Role | Counter | Release |
|---|---|---|---|---|
| Walker | ●○○ | Crowds that lean on walls | Any melee, good walls | 1.0 |
| Runner | ●●○ | Rushes gaps, flanks you on runs | Close gaps, spike traps | 1.0 |
| Brute | ●●● | Smashes gates | Traps, fire, range | 1.0 |
| Crawler | ●○○ | Ambushes under cars and in grass | Flashlight, Scout's nose | 1.0 |
| Screamer | ●●○ | Its shriek calls zombies within 100 m | Kill it quietly and fast | 1.0 |
| Bloater | ●●○ | Bursts into a toxic cloud | Ranged attacks, throwables | 1.0 |
| Drowned | ●●○ | Lurks in shallows and under docks | Light, boats, avoid wading | 1.0 |
| Horde boss | ●●● | Leads Big Nights, drops a blueprint | Prepared defenses | 1.0 |
| Frostbitten / Burrower / marsh variant | ●●○ | Map signatures | Map-specific | Post-launch (with their maps) |

- **Zombies that change over time:**
  - from about night 15, walkers wear scrap armor (blunt weapons and fire work best)
  - from about night 20, Screamers travel in packs of three
  - from about night 25, the boss brings escorts

  The radio warns you each time.
- **AI:** a behavior tree per type, a per-zombie blackboard, and utility scoring for target choice (player, noise, wall, light) with hysteresis. Runners prefer gaps, Brutes prefer gates. Flow fields drive crowds, stuck timers force a repath, and decisions run at 5–10 Hz on a staggered schedule.
- **Roaming hordes** drift toward noise and are shown on the map once spotted.
- **Night director:** it builds waves from the night number, your defense rating, recent noise and map modifiers. It targets the **weakest wall** and forecasts at dusk. HP grows about 1.1–1.15× per night.
- **Environmental threats:** storms, fog, cold, heat, **fire spread** (wood walls, dry grass) and **toxic zones** (masks needed, best loot inside).

---

## 8. Base, building, survivors and Scout

### 8.1 Building
- A **1 m grid** with **2 m wall segments** that **snap to sockets.** Placement is checked before any cost is taken.
- **Maze safety:** you can't seal the base off from its own gate.
- The game shows your **defense rating** and **weakest wall**.
- **Keys:** B build mode (Esc or Done leaves); click or ✓ places, R rotates, Shift chains, U upgrades, X demolishes (50% refund), hold E repairs. R and X mean rotate and demolish only in build mode. On phones: the Build button, drag the ghost, ↻ and ✓ (mockup 40).
- **Categories:**
  - **walls:** wood → scrap → concrete → reinforced, plus firing slits, spiked walls and wall walks
  - **gates**
  - **traps:** spike strip, barbed wire, tripwire alarm, fire trench, electric fence
  - **light and power:** generator, solar, battery bank, floodlights, cables, power budget
  - **food and water:** garden beds, greenhouse, rain collector, filter, smoker
  - **stations**, **storage** and **decor**

### 8.2 Stations
| Station | Does | Unlock |
|---|---|---|
| Workbench I–III | Tools, weapons, traps | Tech tree |
| Sawhorse | Logs → planks | Early |
| Scrap furnace | Scrap + fuel → metal parts, nails | Metalworking |
| Forge | Advanced metal parts, weapon mods | Late Metalworking |
| Rain still / filter | Clean water | Early |
| Smoker / kitchen | Meals, smoked fish | Early |
| Med station | Bandages, medicine (herbs) | Mid |
| Radio bench | Radio events, mast parts, base level 4 | Electrics |
| Garage | Vehicle assembly | Base level 3 |
| Dock | Small boats, boat repair | Basic tools |
| Shipyard (claimed location) | Big hull restoration | Metalworking |
| Compost bin / oil press / seed store | Farming outputs, biodiesel | Farming tech |
| Fish-cleaning table | Bait, fish oil | Fishing |

Stations **work while you're away** and show a "stations working" queue.

### 8.3 Base levels and size
| Level | Walled core | Wall segments | Typically adds |
|---|---|---|---|
| 1 | 20 × 16 m | 36 | Cabin, rain tank, garden bed |
| 2 | 24 × 18 m | 42 | Workbench, generator |
| 3 | 26 × 22 m | 48 | Watchtower, bunkhouse (2 beds), garage |
| 4 | 28 × 24 m | 52 | Greenhouse, solar, 3rd bed, concrete walls |
| 5 | **32 × 28 m** | 60 | Second floor, roof radio mast, 4th bed, second tower |

- The **whole home area** with fenced fields and the lake dock is about **70 × 40 m** (mockups 30 and 33).
- **Every expansion means more wall to defend.**
- **Upgrades are visible in the world.**

### 8.4 Outposts
- Small (**12 × 12 m**, 4 wall pieces) and undefended, with a bed, a stash and fast travel.
- **One island outpost** on Mirror Lake, available after your first boat (O1).

### 8.5 Survivors (cap of 4, set by beds)
| Role | Effect |
|---|---|
| Mechanic | Repairs walls overnight (about 30% less dawn damage), slowly maintains vehicles and boats |
| Medic | Heals everyone at dawn, cures infection |
| Cook | Meals use 25% less food and give a stamina buff |
| Guard | Mans the watchtower: earlier warnings, shoots at night |
| Scavenger | Brings back a small loot bundle at dawn |
| Farmer | Waters and weeds, raises soil quality, runs the compost |
| Fisher | Checks traps, runs the smoker, small catch when a boat is docked |

- Survivors are recruited mostly from **distress calls.** They need food and a bed and have a mood.
- If neglected they work at half effect, but they **never leave or die off-screen.** They can be **injured in breaches.**
- **They never go on runs:** Rook does all the exploring.

### 8.6 Scout, the dog companion
- Found on day 2.
- **Commands:** Follow, Stay, Guard, Lure, Fetch.
- **Nose:** marks loot within ~15 m and reveals hidden Crawlers.
- **Guard:** barks toward the weakest wall at night.
- **Lure:** pulls 1–3 zombies away.
- **Bond** levels up as you feed and use him, and he eats from base food.
- **He never dies:** when badly hurt, he limps home and recovers by dawn.

---

## 9. Scavenging, resources and inventory
| Resource | Sources | Uses |
|---|---|---|
| Scrap → metal parts | Cars, machinery, fences | Walls, traps, weapons, repairs |
| Logs → planks | Trees (axe), furniture, pallets | Early walls, fuel, arrows |
| Stone | Rocks (pickaxe) | Foundations, furnace, concrete |
| Nails, wire, cloth, tape | Houses, hardware store, furnace, flax | Recipe "glue" |
| Fuel / **biodiesel** | Gas stations (need power), siphoning, the oil press | Generator, vehicles, boats, molotovs |
| Food and water | Houses, crops, fish, rain | Survival, meals |
| Medicine, electronics, fuses, batteries | Clinic, shops, masts, cars | Healing, power, relay repairs |
| Seeds | Houses, farms, the trader, harvests | Farming |
| Fish, bait, fish oil | Water, traps, compost worms | Food, bait, lamp fuel, trade |
| Vehicle and boat parts | Wrecks, garages, shipyards, the trader | Vehicles and boats |
| Blueprints | Rare containers, bosses, wrecks, sealed cases | Unlocks |

- **Tool tiers gate what you can gather:**
  - fists: brush
  - crowbar: crates, car trunks, scrap
  - axe: trees
  - pickaxe: rock and ore
  - wrench: machinery and engine parts
- **Loot rules:** weighted drop tables, slow regrowth and restocking, and scarcity near home that pushes you outward. **Looting makes noise.**
- **Inventory:** a **12-slot backpack** (expandable through bags, skills and vehicles), equipment slots (head, body, hands, feet, primary, ranged, tool, back), a **quickbar 1–5**, a home **stash** (shared with outposts by radio later), and vehicle and boat cargo.

---

## 10. Crafting and progression
- **Tech tree:** Basic tools → Workbench I → Metalworking → Electrics → Radio. There are also branches for Farming, Fishing, Vehicles and Boats. Tech unlocks stations, and stations unlock recipes.
- **Multi-step chains** (logs → planks → wall). **Crafting is atomic** (inputs are taken only if the result fits). A **"Track on map"** button marks where missing parts can be found.
- **Progression layers:**
  1. **XP and skill points:** 4 trees with meaningful perks: Scavenger, Fighter, **Engineer** (Rook's specialty) and Survivor.
  2. **Blueprints.**
  3. **Base level** 1–5.
  4. **Map progress:** masts, the grid and the rescue signal %.
  5. **Account-wide carry-over:** skills, known blueprints and cosmetics carry to new maps. Bases and loot stay with their map.
- **Difficulty** scales with the night number and the explored ring, **not** with your level.

---

## 11. Farming
- **The loop:** find or save seeds → plant → water → (fertilize) → harvest → save seeds.

| Where | Pros | Cons |
|---|---|---|
| Garden beds (inside) | Safe | Small (6 plants) |
| Greenhouse (inside) | Weatherproof, **grows in winter** | Costs glass |
| Fields (outside) | 18–30 plants | **Trampled at night** unless fenced, trapped or lit. Crows (Scout or a scarecrow chases them) |

- **Growth** takes 2–8 in-game days, in 4 visible stages.
- **Water:** one 0–100% bar per plot. Rain fills it, heat drains it 1.5× faster. Water with a **watering can**, a **sprinkler** (needs power) or the farmer survivor.
- **Soil quality:** ★ to ★★★ via **compost** (+25% yield per star).
- **Weather:** storms flatten tall crops, and frost kills crops outside the greenhouse.

| Crop | Days | Water | Output |
|---|---|---|---|
| Lettuce / radish | 2 | High | Quick food |
| Potato | 4 | Low | Filling food, stores well |
| Corn | 6 | Med | Food, feed |
| Pumpkin | 8 | Med | Big food. A pumpkin pile works as a horde lure |
| Herbs | 5 | Low | Medicine |
| Flax / cotton | 6 | Med | Cloth, rope, bandages |
| Sunflower / rapeseed | 7 | Med | Cooking oil, **biodiesel** |
| Wheat | 7 | Low | Bread, bait |

**Upgrades:** better tools, compost bin, scarecrow, sprinkler, bigger greenhouse, oil press, seed storage.

---

## 12. Fishing
- **How it works:** pick a spot → cast → wait for a bite → reel with **one tension bar**. Hold to reel, release to ease off. Slack lets the fish escape, too tight snaps the line.
- **Fish behave differently:** big fish have a narrower sweet spot, trout dart, catfish pull steadily.
- **Quick-fish** option: one button, slightly lower yield.
- **Species** (~24 catches per map):
  - river: trout, perch
  - lake: perch, carp, golden carp
  - marsh: catfish (at night)
  - coast: mackerel
  - deep water (boat only): cod, halibut
  - **junk and treasure:** message bottles (lore), sealed cases (blueprints), tackle boxes
- **Bonuses:** dawn and dusk +30%, rain +20%. **Fish shadows** mark good spots.
- **Gear:** improvised → fiberglass → carbon rods, bait (worms from compost, bread, fish chunks), lures, **fish traps** (passive, check daily), a **cast net** (boat), a **net winch** (trawler) and a **spear** (silent, in shallows).
- **Connections:** food and smoked fish, fish oil, guts → compost → worms → bait, boats → rare species, the fish log → journal and challenges. **Danger:** shorelines attract wanderers, and the Drowned lurk at night docks.

---

## 13. Vehicles
1. **Find a donor chassis** (wrecks, garages). You find these, never craft them, except the bicycle.
2. **Scavenge parts:** engine, wheels, battery, fuel tank, seats, cargo bed or rack, ram bar, armor, lights. Parts have **quality 1–3** and **durability**.
3. **Assemble on the Garage lift.** Parts snap into **part slots**, the same idea as building sockets. The vehicle drives once the required slots are filled.
4. **Repair, upgrade and customize:** paint, decals, nameplate, tow trailer.

| Vehicle | Obtained | Cargo | Strength | Trade-off |
|---|---|---|---|---|
| Bicycle | Craft | 4 | Silent, no fuel | Slow, no protection |
| Motorbike | Restore | 6 | Fastest | Fragile, loud |
| Pickup | Restore | 24 + trailer | All-rounder, Scout rides along | Loud, thirsty |
| Van | Restore | 36 | Hauling, can be a mobile bed | Slow, road-only |
| Armored truck | Late blueprint | 30 | Plows through crowds | Very loud, very thirsty |

- **Fuel:** gas pumps (they need the grid restored), siphoning, the trader, and **biodiesel** from crops.
- **Balance:** engines are loud; ramming is limited (Brutes stop you dead, and it wears parts); wrecks block roads; a vehicle parked outside the walls can be smashed at night (the garage keeps it safe).
- **Uses:** long-distance trips, hauling cargo, escapes, headlights that slow zombies, and **alarms and horns as lures** (Horde Tides).

---

## 14. Boats and shipbuilding
| Boat | Obtained | Cargo | Speed / noise | Waters | Signature use |
|---|---|---|---|---|---|
| Raft | Craft (logs, barrels, rope) | 6 | Slow / silent | River, lake, marsh | Cross the broken bridge, marsh caches |
| Rowboat | Restore a wreck | 10 | Medium (stamina) / quiet | + calm coast | Quiet fishing, Flooded Lowtown |
| Motorboat | Restore + outboard motor | 16 | Fast (fuel) / loud | + open coast | **Relay Mast 4**, wrecks, escapes |
| Trawler | Shipyard, 3-day restoration | 40 | Medium (diesel) / medium | + deep sea | **Mobile outpost**, net fishing, deep salvage |

- **Stations:** the **Dock** for small boats and repairs, and the **Shipyard** for big hulls. Boats use the **same part-slot system** as vehicles.
- **Upgrades:** hull plating, outboard Mk I–III, sail (silent, slow, needs wind), cargo crates, net winch, salvage hook, spotlight, paint and name.
- **Risks:** storms (capsizing, lost cargo), running aground, the Drowned, fuel.

---

## 15. Unique features

### 15.1 Rekindle the Grid
- **The idea:** Rook restores **substations and power lines** across the map, and **zones light back up.**
- **The grid** is a graph: substations are nodes, lines are edges.
- **Powered zones get:**
  - streetlights: safe lit corridors at night
  - working **gas pumps**, freezers and shops
  - electric fences and pumps at outposts
  - battery and radio charging
- **Outages** from storms and Brutes arrive as radio events.
- **The trade-off:** powered zones hum and glow, which **attracts zombies and Horde Tides.**
- **Why it matters:** it turns the title into a mechanic. The night map *is* your progress.

### 15.2 Horde Tides
- **The idea:** a few **huge migrating hordes** (100–300 zombies) move across the map like weather (about 2 tiles per day). You can't kill a tide, but you can **steer** it.
- **Forecast** by the radio and the watchtower.
- **Steering tools:** lures (car alarms, fireworks, a looping radio, a boat horn, pumpkin piles), terrain (rivers block tides, bridges funnel them), blowing a bridge, and powered zones.
- **Uses:** pull a tide away from home before a Big Night, or drive it through a town to clear it for looting.
- **Risk:** a tide you lured can turn on you.

---

## 16. Living-world systems
- **Radio events:** 2–3 each morning:
  - supply drops
  - distress calls (survivors)
  - horde warnings
  - trader location
  - weather reports
  - outages

  They come from seeded weighted tables. **Each repaired mast unlocks more channels**, including the rescue frequency.
- **Wandering trader (Mack):** he visits an outpost every 3–4 days and stays about a day. Rotating stock (ammo, medicine, batteries, rare blueprints). **Trust 1–5.** He never sells walls or relay parts, and there's **no real-money currency.**
- **Weather:**

  | Weather | Effects |
  |---|---|
  | Rain | Your noise −30%, zombie sight −25%, tanks fill, fire can't spread, you get wet |
  | Fog | Short sight lines |
  | Storm | Lightning can knock out a floodlight unless it has a **lightning rod**. Thunder masks gunshots. Dangerous seas |
  | Heat | Water drains ×1.5 |
  | Clear | — |

  The radio shows a **5-day forecast.**
- **Seasons** (post-launch): about 10 nights each.
  - spring: mud, more zombies
  - summer: crop booms
  - autumn: harvest, fog
  - winter: warmth rule, no outdoor crops
- **Journal and lore:** about 40 notes, photos and tapes per map. Some are **clues to hidden stashes**, completed sets give decor, and Rook keeps his own **lineman logbook.**
- **Challenges:** 3 daily and 2 weekly. **Cosmetic rewards only.** They work **offline** (seeded from the date).
- **Photo mode:** free camera, filters, time of day, poses, hide HUD, frame and logo, PNG capture.

---

## 17. Maps
| Map | Biome | One-rule twist | Signature threat | Release |
|---|---|---|---|---|
| **Pinewood Hollow** | Countryside, lake, river, coast, marsh | Farming, masts and water (the baseline) | Brute · thunderstorms | **1.0** |
| **Harbor City** | Downtown, docks | **Verticality:** rooftop bases, ziplines, interior floors | Screamer · smoke and fire | **1.0** |
| Frostline Pass | Mountains | **Warmth meter**, blizzards, frozen lakes | Frostbitten · whiteouts | Post-launch |
| Saltmarsh Bayou | Wetlands | **Rising water**, stilt bases, boats | Bloater · thick fog | Post-launch |
| Dust Basin | Desert | **Water scarcity, heat**, solar power | Burrower · sandstorms | Post-launch |
| Quarantine Zone, Island Chain | Lab complex / islands | Toxic interiors / boats only | — | Ideas (later) |

- **What makes a new map:** a tile kit, one rule module, one zombie variant, an objective layout, and a lighting and fog preset.
- **Community seeds and a map editor** are later ideas (tile kits are already data).

---

## 18. Visuals, camera, UI and audio
- **Look (D1):** mockup 16.
  - **Shapes:** low-poly, flat and chamfered, with smooth-shaded characters and subtle surface grain.
  - **Light and atmosphere:** warm sun with cool shadows, golden-hour moods, distance haze.
  - **Night:** genuinely dark, lit by warm practical lights (light means safety).
- **Palette roles:** grass and wood for life and shelter, concrete for defense, asphalt for ruin. **Orange is only for Rook, loot cues and the primary action.** Desaturated green skin means a threat.
- **Reference policy:** *Last Day on Earth* is used only for camera, tone and density conventions, never for characters, names, UI, assets or monetization.
- **Each map** has its own lighting and fog preset, while the UI palette stays the same.
- **Camera (D5):** perspective (~26–38° FOV, ~42–52° pitch, 45° yaw by default), with an orthographic option. The player can turn the camera (snapping to 45° steps by default; Q/R or right-drag on desktop, right-thumb drag on touch). A zoomed-in view for exploring and a zoomed-out view for building and defending.
- **HUD (D4):**
  - **Panels:** dark glass panels; menus use the off-white "paper" style; the map screen uses the diorama style.
  - **Layout:** vitals top-left, clock top-center, minimap and objectives top-right, quickbar bottom-left, actions bottom-right.
  - **Contextual elements:** hold-to-interact rings, a noise ring, "?" and "!" markers above zombies, a wall-HP tag at breaches, the next-wave card.
- **Quick settings:** HUD theme and opacity, blood (Off/Low/Full), camera mode, FOV, zoom, screen shake, graphics tier (Low/Medium/High/Auto), night pause.
- **Desktop and mobile (approved 2026-11-08, [`MOBILE_PLAN.md`](MOBILE_PLAN.md)):** one game and one codebase. The layout adapts by size class.
  - **Gameplay is landscape only on phones**, with a "turn your phone sideways" card in portrait. Menus work in both orientations.
  - **Touch controls** (mockups 37, 43):
    - a floating stick (sprint past the rim)
    - an action arc around Attack (tap = aim assist, on by default for touch; hold and drag = manual aim)
    - a context button that appears only when it applies
    - a tappable quickbar
    - right-thumb camera turn and pinch zoom
  - **Every interactive element is at least 44 pt**, inside the safe area, never covered, and works by touch. Menus never depend on hover, right-click or Esc.
  - **First mobile targets:** iPhone 13 to 17 on iOS 17+ (Safari and other WebKit browsers). A one-time "Add to Home Screen" tip gives true full screen.
- **Accessibility:**
  - controls: rebinding, gamepad, touch (landscape), quick-fish
  - visuals: colorblind-safe cues (shape, icon and color), text scaling
  - motion and sound: reduced motion and flashing, subtitles for audio cues
- **Audio:** buses (Master, Music, SFX, Ambience, UI, Voice), loudness targets around −24 LUFS on desktop and −18 on mobile, ducking, **adaptive music** stems driven by a 0–1 threat value, and varied SFX pools.

---

## 19. Feature ledger (nothing dropped)

Every feature has an ID, a release target and the batch that builds it (batches are defined in BUILD_PLAN.md §6). **This ledger is checked after every batch**, and a feature only changes status here.

| ID | Feature | Release | Batch |
|---|---|---|---|
| F01 | Three.js engine core, loop, tiers, mockup-16 look | 1.0 | B01–B05 |
| F02 | Perspective/ortho camera, follow, zoom | 1.0 | B03 |
| F03 | Rook controller (move, sprint, crouch, dodge, stamina) | 1.0 | B06 |
| F04 | Segmented character animation (Rook, zombies, survivors, Scout) | 1.0 | B07, B24 |
| F05 | Melee combat, durability, feedback tiers | 1.0 | B08 |
| F06 | Blood/gore setting, warning, parental lock | 1.0 | B08, B11 |
| F07 | Zombie AI (BT + utility + flow fields), Walker and Runner | 1.0 | B09 |
| F08 | Walls, breach, repair, first wave; death and backpack drop | 1.0 | B10 |
| F09 | HUD (dark/light/auto/opacity), quick settings, pause | 1.0 | B11 |
| F10 | Day/night phases | 1.0 | B12 |
| F11 | Items, inventory, equipment, quickbar, stash | 1.0 | B13 |
| F12 | Scavenging, tool tiers, drop tables, regrowth | 1.0 | B14 |
| F13 | Noise and light systems, stealth, takedowns, flashlight | 1.0 | B15 |
| F14 | Survival meters, graded consequences, infection (Hard) | 1.0 | B16 |
| F15 | Building (grid, sockets, tiers, maze safety, defense rating) | 1.0 | B17 |
| F16 | Crafting (tech tree, stations, atomic, queue) | 1.0 | B18 |
| F17 | Night director, forecast, Big Nights, bell, breach cost | 1.0 | B19 |
| F18 | Dawn report, XP, 4 skill trees, blueprints | 1.0 | B20 |
| F19 | Save/load (versioned, atomic, backup, export) | 1.0 | B21 |
| F20 | Tiles, streaming, seeded variation and validation | 1.0 | B22 |
| F21 | Power (generator, solar, cables, budget, floodlights), traps, Brute | 1.0 | B23 |
| F22 | Scout the dog | 1.0 | B24 |
| F23 | Radio events | 1.0 | B25, B46 |
| F24 | Water rendering, lake and river, swimming, depth bands | 1.0 | B26 |
| F25 | Fishing (tension bar, quick-fish, river and lake species, smoker) | 1.0 | B27, B43 |
| F26 | Farming (beds, 4 starter crops) | 1.0 | B28, B42 |
| F27 | Audio system, adaptive music | 1.0 | B29 |
| F28 | Roof cut-away, interiors, slice polish | 1.0 | B30 |
| F29 | Full Pinewood Hollow, POIs, landmarks, danger rings | 1.0 | B31 |
| F30 | Map screen (diorama style), fog of war, track-on-map | 1.0 | B32 |
| F31 | Coast, marsh, Flooded Lowtown, islands, wrecks, the Drowned | 1.0 | B33 |
| F32 | Garage, part-slot system, bicycle, pickup | 1.0 | B34 |
| F33 | Driving model, fuel, motorbike, trailer, limited ramming | 1.0 | B35 |
| F34 | Dock, raft, rowboat, buoyancy | 1.0 | B36 |
| F35 | Motorboat, boat HUD, wreck salvage, lighthouse isle | 1.0 | B37 |
| F36 | Outposts, fast travel, island outpost, siege simulation | 1.0 | B38 |
| F37 | Relay masts, Final Night, rescue, Campaign/Endless/Custom | 1.0 | B39 |
| F38 | Survivors (7 roles, needs, injuries, jobs) | 1.0 | B40 |
| F39 | Wandering trader | 1.0 | B41 |
| F40 | Full farming (fields, soil, compost, sprinkler, greenhouse winter, crows, trampling, 8 crops, oil press, biodiesel) | 1.0 | B42 |
| F41 | Full fishing (all species, lures, traps, net, spear, junk and treasure, fish oil) | 1.0 | B43 |
| F42 | Weather effects, forecast, lightning rod; fire spread, cold/heat, toxic zones and masks | 1.0 | B44 |
| F43 | Crawler, Screamer, Bloater, horde boss, evolving zombies, roaming hordes | 1.0 | B45 |
| F44 | **Rekindle the Grid** | 1.0 | B46 |
| F45 | **Horde Tides** | 1.0 | B47 |
| F46 | Signature sites, lock-and-key, safe rooms | 1.0 | B48 |
| F47 | Shipyard, trawler, full boat upgrades; van, armored truck, vehicle customization | 1.0 | B49 |
| F48 | Full weapon roster, throwables, mods, forge | 1.0 | B50 |
| F49 | Base levels 1–5 visible upgrades, bunkhouse, second floor, decor, med station | 1.0 | B51 |
| F50 | Harbor City (verticality, ziplines, smoke/fire), account-wide carry-over | 1.0 | B52 |
| F51 | Journal and lore, daily and weekly challenges, cosmetics | 1.0 | B53 |
| F52 | Photo mode | 1.0 | B54 |
| F53 | Mobile touch controls, responsive HUD | 1.0 | M1, M2 (polish B55) |
| F54 | Accessibility, rebinding, gamepad, subtitles, colorblind | 1.0 | B56 |
| F55 | Balance, tuning tools, onboarding and tutorial | 1.0 | B57, B59 |
| F56 | Performance tiers final, PWA/offline, browser matrix | 1.0 | B58 |
| F57 | Release build, hosting, store page | 1.0 | B60 |
| F58 | Seasons | Post | P01 |
| F59 | Hard mode, permadeath, weekly seeded runs, leaderboards | Post | P02 |
| F60 | Frostline Pass (warmth, Frostbitten, blizzards) | Post | P03 |
| F61 | Saltmarsh Bayou (rising water, stilt bases, marsh variant) | Post | P04 |
| F62 | Dust Basin (water scarcity, heat, Burrower, sandstorms) | Post | P05 |
| F63 | Co-op for 2 players (Jess) | Post | P06 |
| F64 | Island start (Custom option) | Post | P07 |
| F65 | Cloud saves | Post | P08 |
| F66 | Quarantine Zone, Island Chain maps | Post | P09 |
| F67 | Community seeds and map editor | Post | P10 |
| F68 | Desktop wrapper / Steam (if O5 = yes) | Post | P11 |

---

## 20. Release scope

### 20.1 Version 1.0 (initial complete release)
- F01–F57: two maps (Pinewood Hollow and Harbor City), Campaign, Endless and Custom.
- Everything above marked **1.0**: all water, vehicles, boats, farming, fishing, survivors, Scout, radio, trader, weather, both unique features, journal, challenges, photo mode, mobile, accessibility.

### 20.2 Playable milestones before 1.0
| Gate | What's playable |
|---|---|
| G0 | Look and performance test scene |
| G1 | The core fight |
| G2 | The full day/night loop on a small area |
| G3 | The vertical slice: home + 2 tiles, Scout, radio, beds, lake fishing |
| G4 | The full Pinewood Hollow campaign, with vehicles and boats |
| G5 | All 1.0 systems on Pinewood |
| G6 | Release |

### 20.3 Post-launch (in this order, with dependencies)
| Update | Feature | Depends on |
|---|---|---|
| P01 | Seasons | Weather, farming |
| P02 | Hard mode + leaderboards | Needs a small backend (RESOURCES.md) |
| P03–P05 | New maps | Tile kits, map-rule framework |
| P06 | Co-op | Command-driven sim, needs an authoritative server |
| P07 | Island start | — |
| P08 | Cloud saves | Backend |
| P09–P10 | More maps, editor | — |
| P11 | Desktop/Steam | — |

**If 1.0 must be smaller,** features move to updates in this order (flags make it a switch, not a rewrite): photo mode → journal → challenges → trader → trawler and deep sea → van and armored truck. **Nothing is deleted.** It moves to a P-batch and stays in the ledger.

---

## 21. Definition of a complete game (1.0)
Last Light 1.0 is **complete** when all of these are true:
1. **Every 1.0 feature in the ledger (§19) is "Done"** by the batch Definition of Done (BUILD_PLAN.md §8).
2. **Both maps' campaigns are finishable** start to finish (masts → Final Night → rescue), and Endless and Custom work.
3. **Performance budgets are met** for each tier (BUILD_PLAN.md §7.4) in CI, and confirmed by you on your reference devices.
4. **No open P0/P1 bugs** (crash, save loss, softlock, progression blocker). P2 bugs are listed in the release notes.
5. **Saves are reliable:** saves from every pre-release version since G4 load (migration tests), and export/import works.
6. **Accessibility list (§18) shipped.** Keyboard and mouse, gamepad and touch all work for the full game, and every screen passes the touch audit on iPhone 13–17 (MOBILE_PLAN.md §7).
7. **Content warning and gore settings** work, and the parental lock is verified.
8. **The supported browser matrix passes** (BUILD_PLAN.md §5.13).
9. **Documentation is current:** README, player controls, credits and licenses for every third-party asset, CHANGELOG.
10. **It's published** at the chosen host (O2/O5), tagged `v1.0.0`, and **you have signed off at gate G6.**

---

## 22. Mockup index
| # | Mockup | Status |
|---|---|---|
| 01–04 | Original deck (character, compound, night, loop) | Reference |
| 05 | World map (map-screen diorama style) | Map screen style |
| 06 / 07 / 14 | Exploration HUD / build mode / night defense | Current HUD and layouts |
| 08 / 11 / 19 / 22 | Inventory and crafting / dawn and skills / radio and trader / journal and challenges | Menu style |
| 09 / 10 | Maps / threats | Content reference |
| 12 | Mobile | Touch layout |
| 13 / 15 | Visual target (v2) / quality tiers | Superseded by 16 for look; tiers concept kept |
| **16** | **v3 style sample** | **✅ The chosen look** |
| 17 / 18 / 20 / 21 / 23 | Dog / survivors and base levels / weather / photo mode / long game | Feature reference |
| 24–29 | Waterways, vehicles, shipyard, farming, fishing, unique features | Feature reference |
| 30 / 33 | Full base (day) / full base in the open world (v3 look) | Layout and scale reference |
| 31 / 32 | Island option / full base diorama | Option / map-screen style |
| 34 / 35 | Realism sample / detailed Rook | Explored, **not chosen** |
| **36–43** | **Desktop HUD, iPhone HUD, mobile inventory, crafting, build, map, settings, touch controls** | **✅ Approved mobile layouts** ([MOBILE_PLAN.md](MOBILE_PLAN.md)) |

All mockups are in [`mockups/png/`](mockups/png/).
