# Last Light: Open-World Zombie Survival (Browser)
## Game concept and development plan, **v5** draft for review

> **Status:** pre-production draft for review. No game code has been written.
> The numbers here (night counts, timers, map sizes, stats, costs and the schedule) are **placeholders** to be tuned, not commitments.
> This plan builds on the *Last Light handoff brief* and mockups 01–04. Mockups 05–15 are in [`docs/mockups/`](../mockups/). Mockups 06, 07, 12, 13, 14 and 15 are **real Three.js renders** of the proposed look.

### What changed in v2

The core concept, loop, structure and section order are the same as v1. v2 refines them in four ways:

| Area | v1 | v2 |
|---|---|---|
| **Engine** | Three.js recommended | **Three.js r186 confirmed** as the engine. Setup, lighting, glTF and performance patterns follow the *awesome-gamedev-agent-skills* Three.js skills (§10) |
| **Look** | Flat low-poly diorama, no textures, no real lighting | **Stylized realism.** It is still low-poly, but under a real-time sun, shadows, ambient occlusion, fog and practical lights. Proportions are more grounded and places are weathered and cluttered. *Last Day on Earth: Survival* is the genre reference for camera, tone and density, without copying it (§11) |
| **Systems** | Solid outline | Sharpened with genre playbooks (survival-crafting, tower-defense, game AI, game feel, level design, saves): graded needs, refining chains, tool tiers, tech DAG, wave telegraphs and "ring the bell", BT + utility AI, roof cut-away, feedback tiers, adaptive music |
| **Performance** | Budgets listed | **Quality tiers shown with real renders** (mockup 15), adaptive resolution, VAT-animated hordes, profile-first workflow, budgets enforced in CI |

A per-skill list of what was adopted is in [Appendix A](#appendix-a-skill-techniques-adopted).

### What changed in v5 (this update)
- **Your answers are recorded (§14):** the water layout is approved, the 5-vehicle roster is approved with ramming kept limited, both unique features are kept, and fishing goes with my recommendation (§4.2).
- **Base size made concrete (§3.3):** the walled core grows from **20 × 16 m (level 1) to 32 × 28 m (level 5)**. The whole home area is about **70 × 40 m**. Mockup **30** shows the fully built base, and mockup **31** compares the island option to scale.
- **The roadmap (§12) is now milestones and batches,** since Claude builds it. The full coding plan is in [`BUILD_PLAN.md`](BUILD_PLAN_v5.md).

### What changed in v4
- **Water world:** rivers, lakes, a coastline, marshes, flooded areas, islands and offshore wrecks (§2.7). Zombies can't cross deep water, so water becomes defense, a route and a resource.
- **Vehicle building** at a garage: parts, assembly, repairs, upgrades, fuel and customization (§2.8).
- **Shipbuilding** at a dock and shipyard: raft → rowboat → motorboat → trawler, with upgrades and storage (§2.9).
- **Farming** (§4.1) and **fishing** (§4.2) become the long-term food and resource backbone.
- **Two unique features:** **Rekindle the Grid** (§2.10) and **Horde Tides** (§7.2).
- **Mockups 24–29.** Each feature connects to systems already in the plan. Nothing existing was removed.

### What changed in v3
- **Your v2 feedback is applied:** a more realistic look (mockup 16), **blood on kills** with an Off/Low/Full setting, the **dark HUD** with a **Dark/Light theme** setting, and the **slight-perspective camera**. The lowest supported device is still to be decided.
- **13 additions, each with a mockup (17–23):**
  - **At 1.0:** a dog companion (§5.1), survivors (§3.5), radio events (§2.5), a wandering trader (§2.6), weather with gameplay effects (§5.2), zombies that change over time (§7.1), visible base upgrades (§3.6), journal and lore (§8.4), challenges (§8.5), and photo mode (§11.6).
  - **Post-launch:** co-op, seasons, and hard mode with leaderboards (§9.1).
- **Guardrails:** a "won't add" list is now in §0.

---

## 0. One-page summary

**Last Light** is a single-player zombie survival game that runs in the browser. It uses a high 3/4 isometric-feel camera and a **stylized-realistic low-poly** look, rendered with **Three.js**. You play **Rook**, a former power lineman. You keep a walled home alive night after night. During the day you explore a large open world to scavenge, claim outposts, and repair the **relay masts** that will carry a rescue signal out of the region.

**What stays from the handoff**
- Rook, the compound with its 7 buildings, Walker, Runner and Brute, the palette and the Outfit font, and the camera and controls.
- The **Day → Dusk → Night → Dawn** loop and the "lose the generator and the lights go out" tension.

**What v1 added (unchanged in v2)**
- A large explorable world built from tiles that reveal as you explore.
- Deeper base building, scavenging, crafting, survival meters, more zombie types and hazards, and multiple maps.
- The relay-mast objective: "**restore the relay masts and hold out until rescue**."

**Design pillars** (v2 wording in bold)
1. **Plan, don't grind.** You win with good walls, working lights and knowing when to run.
2. **Home is the heart.** Exploration always feeds back into the base, and nights pull you home.
3. **Readable danger.** Every zombie has a role and a counter. Noise and light are systems you can see.
4. **Grounded but warm.** The world outside is weathered and dangerous. Home is the warm light in the dark. Kills can show blood (sprays and pools, adjustable in settings), but there is no dismemberment.
5. **Built for the browser.** It loads fast, scales down to low-end laptops and phones, and saves locally.

**What we won't add (guardrails, v3).** These would turn Last Light into a different game:
- **PvP base raiding.** It breaks "home is the heart" and needs heavy servers.
- **Energy timers, pay-to-skip, or any real-money shortcut.**
- **A big cutscene-driven story campaign.** Story lives in notes, the radio and survivors.
- **More survival meters** (sleep, sanity, disease) on top of food and water.

---

## 1. Core loop and session structure

| Phase | Default length* | What you do | What it feeds |
|---|---|---|---|
| **Day: Scavenge** | ~7 min | Leave the walls, explore, loot, gather, fight small groups, fix masts, claim outposts. Your stations keep working at home | Resources, blueprints, map progress |
| **Dusk: Build** | ~1.5 min (time slows in build mode) | Spend loot on walls, traps, lights and crops. **Read the horde forecast** (size, direction, specials) | Defense rating |
| **Night: Defend** | ~4–5 min, 2–3 waves | Hold the weakest wall, repair, manage fuel and power. Call the next wave early with the **bell** for a bonus | XP, survival |
| **Dawn: Recover** | ~30 s + report screen | Heal, see losses, spend skill points, unlock tools | Progression |

\*One cycle is about **13–15 min** in the open world. The handoff's 8–10 min remains a "short day" setting.

**Pacing rules (v2, from the level-design and tower-defense playbooks)**
- **A sawtooth, not a ramp.** Night difficulty follows a sawtooth: a hard night, then a breather, then a spike, and every 7th night is a **Big Night**. A steady monotonic ramp tires players out.
- **Telegraph specials one wave ahead.** The dusk forecast and the "next wave" card (mockup 14) show the types and direction, so counters feel fair rather than random.
- **"Ring the bell."** Calling the next wave early gives +XP and loot. Experts move faster and newcomers are never punished.
- **Breaches cost twice.** Zombies that get in damage stations and crops and lower the dawn bonus. Leaking is never the optimal play.

**Meta structure per map:** Campaign (restore *N* masts, then survive the **Final Night**), Endless (score is nights survived), and Custom (sliders). These are unchanged from v1.

**If you are away at night:** this is allowed but risky. Your base defends itself and a **simplified siege simulation** resolves the result, as in v1.

---

## 2. Open world design

> Mockup **05 · World map** (the map screen keeps the diorama-tile style as a stylized UI layer): ![World map](../mockups/png/05-world-map.png)

### 2.1 Tile-based world
- **48 × 48 m tiles** are built from hand-designed **tile kits** with **seeded variation**. Pinewood Hollow is about **12 × 12 tiles (~0.33 km²)**.
- **Fog of war:** unexplored tiles are dark and hazy in the world, and dashed on the map. When you enter a tile, it is revealed (on the map screen it rises into place).
- **Generate into data, then validate (v2).** Tile variation is generated into plain data grids from one **seeded RNG**. Every generated tile is checked before use: all doors are reachable, the spawn is safe, and no loot sits inside walls. Hand-placed intent always wins over randomness.

### 2.2 Region layout rules
- **Danger rings:** loot quality and zombie density rise with distance from home.
- **Landmarks** are visible from far away (masts, water tower, hospital). **Light, leading lines and color** guide the player instead of invisible walls.
- **Roads are fast but loud. Woods are slow but quiet.**
- **Scarcity pushes you outward (v2).** Nodes near home regrow slowly, so trips get longer as the game goes on. Better tools open new kinds of nodes further out.

### 2.3 Points of interest and **signature sites** (v2)
POIs are the same as v1 (houses, hardware store, gas stop, farm, clinic, mast sites, outposts). v2 adds **signature sites**: 1–2 per map, multi-room, interior-heavy locations with a clear danger rating, recommended gear, and a **lock-and-key route**. Examples are the water treatment plant (fuse → pump room → valve key) and the police station (keycard → armory).

| Rule (from level-design) | How it applies |
|---|---|
| Teach, then test | Each site introduces its gimmick (alarms, dark rooms, Crawlers) in a safe room before a dangerous one |
| Critical path plus optional loops | One guaranteed route to the objective, with side rooms for bonus loot |
| No soft-locks | Every key is reachable before its lock. This is validated in CI by a reachability check |
| Breathers | A safe room with a bed or save point before each site's climax |

Interiors use **roof and upper-floor cut-away**: when Rook enters a building, the roof fades out and the walls nearest the camera become see-through.

### 2.4 Traversal
Traversal: on foot (sprint and dodge use stamina, and **crouch** halves noise), **swimming** (short distances, §2.7), **vehicles** (§2.8), **boats** (§2.9), map-specific ziplines, and fast travel between owned outposts by day.

---

### 2.5 Radio events (v3)
> Mockup **19 · Radio and trader**: ![Radio and trader](../mockups/png/19-radio-trader.png)

Each morning the **radio bench** offers **2–3 events** that make the day different. Rook's lineman background makes the radio the natural way to deliver them:

| Event | What happens | Why it's fun |
|---|---|---|
| **Supply drop** | A crate lands at a set time somewhere on the map, possibly holding a blueprint | A race against zombies drawn by the noise |
| **Distress call** | A survivor is trapped somewhere | Rescue them and they join the compound (§3.5) |
| **Horde warning** | A big horde is moving. It sets tonight's direction and size | Time to plan your defenses |
| **Trader location** | Where and when the trader appears (§2.6) | A reason to travel |
| **Weather report** | A 5-day forecast (§5.2) | Plan your runs around the weather |

Events come from **weighted tables per day and map**, seeded so runs can be repeated. **Each repaired relay mast unlocks more channels** (rarer events and, eventually, the rescue frequency), which ties the side content to the main objective. Endless mode never runs out of goals.

### 2.6 Wandering trader (v3)
- **Mack the Peddler** (placeholder name) rolls his cart into an outpost every **3–4 days** and stays about a day.
- He swaps surplus for scarce things: ammo, medicine, batteries, and rare blueprints. His stock rotates on every visit.
- **Trust 1–5** grows with each trade and unlocks better offers.
- **Limits:** he never sells walls or relay-mast parts, and there is **no real-money currency**. For designers, he is a tool to fix resource droughts.

### 2.7 Water world: rivers, lakes, coast and more (v4)
> Mockup **24 · Waterways** (Three.js render): ![Waterways](../mockups/png/24-waterways.png)

Every map gets a **water profile**. Pinewood Hollow's:

| Water body | Role in play | Access |
|---|---|---|
| **Alder River** | Splits the map in two. Fords at a few shallow points, two bridges (one is out). Good trout fishing | Wade at fords, swim, raft or rowboat |
| **Mirror Lake** | Calm, safe-ish water next to home. Lake island with a cache. The best place to learn fishing and boats | Any boat |
| **Gull Bay coast** | A coastline along one map edge with docks, a shipyard, **offshore wrecks** and the **lighthouse isle (Relay Mast 4)** | Rowboat on calm days, motorboat and up |
| **Reed marsh** | Shallow channels, fog, the **Drowned** variant, rare herbs and catfish | Raft or rowboat only (motors foul in the reeds) |
| **Flooded Lowtown** | A flooded neighborhood: loot on rooftops and in attics, eerie and quiet | Boat only |

**Rules that keep it simple**
- **Depth bands:** shallow (wade: slow, noisy splashing), swim (no weapons, stamina drain, a full pack slows you down, and you can drop gear), and deep (only boats are safe for long).
- **Zombies don't swim deep water.** Rivers act as natural walls, bridges become chokepoints (ties into Horde Tides, §7.2), and anchoring offshore is a valid way to survive a bad night. A late-game **island outpost** is possible but small (§3.4 wall budget).
- **New zombie variant, the Drowned:** it lurks in shallows and under docks, grabs swimmers and small boats, and is slowed by light (spotlights help).
- **Water and weather:** storms make open water dangerous for small boats, rain raises rivers (some fords close), and fog cuts sight on the marsh.

**Three.js feasibility:** water is a per-tile flat plane with a cheap shader: gentle vertex waves, a depth tint from a baked per-tile depth texture, shore foam from a baked distance field, and a Fresnel plus environment-map reflection. **No real-time planar reflections** (too costly in browsers). Rivers are spline meshes with scrolling flow normals. Low tier uses a flat colored plane with no foam. Buoyancy uses the **same wave function on the CPU** (sampling 4 points per boat), so boats bob with the visible waves without a physics engine.

### 2.8 Vehicle building (v4)
> Mockup **25 · Vehicles and garage**: ![Vehicles](../mockups/png/25-vehicles.png)

**How it works**
1. **Find a donor.** Wrecks on roads and in garages are restorable chassis. Each vehicle type has a chassis that you find, never craft (except the bicycle).
2. **Scavenge parts:** engine, wheels and tires, battery, fuel tank, seats, cargo bed or roof rack, ram bar, armor plates, lights. Parts have **quality (1–3)** and **durability**. The crowbar pries parts off wrecks, the wrench removes engine parts, and that work is noisy.
3. **Assemble at the Garage** (a new station, base level 3). The vehicle sits on the lift and parts snap into **slots**, the same "socket" idea as building (§3.1). It drives once its *required* slots are filled (chassis, engine, wheels, battery, fuel tank). Optional slots add capability.
4. **Repair and upgrade** with scrap, metal parts and better components. Weld on armor after the Metalworking tech. **Customize** with paint, decals and a nameplate (cosmetic; challenge rewards plug in here).

| Vehicle | How you get it | Cargo | Strengths | Trade-offs |
|---|---|---|---|---|
| **Bicycle** | Craft (workbench) | 4 | Silent, no fuel | Slow, no protection |
| **Motorbike** | Restore | 6 | Fastest, squeezes past wrecks | Fragile, loud, 1 seat |
| **Pickup** | Restore | 24 + trailer | All-rounder, rams walkers, Scout rides along | Loud, thirsty |
| **Van** | Restore | 36 | Hauling, or a mobile outpost with a bed | Slow, wide, can't go off-road |
| **Armored truck** | Late blueprint + parts | 30 | Shrugs off crowds, plows roadblocks | Very loud and thirsty |

**Fuel management:** gasoline comes from gas stations (pumps need **power**, which ties into Rekindle the Grid, §2.10), siphoning wrecks, and the trader. **Biodiesel** comes from an **oil press** (sunflower or rapeseed crops, §4.1). Fuel use shows on the HUD. Running dry strands you, which is a real risk on long trips.

**Why it matters:**
- **Long-distance exploration:** the outer danger rings and the far coast are reachable in a day.
- **Transport:** a pickup and trailer haul a whole stack of scrap, which means bigger builds.
- **Escapes:** floor it out of an overrun town, and headlights slow zombies.

**Balance:** engines are **loud** (noise system), roads are blocked by wrecks (clear them with the winch or go around), a vehicle parked outside the walls can be smashed at night (the garage protects it), and **ramming wears parts** while Brutes stop you dead.

**Three.js feasibility:** an **arcade raycast vehicle**: 4 downward rays for suspension, simple tire grip and slip, and steering curves. There's no full physics engine, so it's cheap and predictable, and the same approach works on the 20 Hz sim with interpolation. Vehicles are few (fewer than 10 per tile), so each is a regular low-poly glTF with swappable part meshes (one material atlas per vehicle).

### 2.9 Shipbuilding (v4)
> Mockup **26 · Shipyard and boats**: ![Shipyard](../mockups/png/26-shipyard.png)

**Two stations:** a **Dock** (a buildable, waterside piece of the base or an outpost) for small boats and repairs, and the **Shipyard** (a found location on the coast that you claim like an outpost) for restoring big hulls over several days.

| Boat | How you get it | Cargo | Speed / noise | Waters | Signature use |
|---|---|---|---|---|---|
| **Raft** | Craft: logs, barrels, rope | 6 | Slow / silent | River, lake, marsh | Cross where the bridge is out, reach marsh caches |
| **Rowboat** | Restore a wreck: planks, tar, oars | 10 | Medium (stamina) / quiet | + calm coast | Quiet fishing, Flooded Lowtown, sneaking |
| **Motorboat** | Restore + outboard motor | 16 | Fast (fuel) / loud | + open coast | **Lighthouse isle (Relay Mast 4)**, wrecks, escapes |
| **Trawler** | Shipyard restoration (3 days, multi-part) | 40 | Medium (diesel) / medium | + deep sea | **Mobile outpost** (bed + stash), net fishing, deep salvage |

**Upgrades:** hull plating, outboard Mk I–III, a sail (silent and free but slow, needs wind), cargo crates, a net winch, a salvage hook, a spotlight, and paint and name. Boats use the **same part-slot system as vehicles** (an outboard motor is a garage-built part), so it's one system to learn.

**What water unlocks:**
- **Relay Mast 4** on the lighthouse isle makes boats part of the main objective.
- **Offshore wrecks** for salvage: blueprints, engine parts and sealed cargo.
- Flooded rooftop loot, deep-water fishing, and **safe water at night**.

**Risks:** storms (small boats can capsize, and you lose some cargo), running aground in the marsh, Drowned grabbing low boats, and fuel.

**Three.js feasibility:** boats are kinematic, with buoyancy from the shared wave function (§2.7), a simple drag and thrust model, and wake rings as decals. A boat is a single draw call plus its crew.

### 2.10 Unique feature A: Rekindle the Grid (v4)
> Mockup **29 · Unique features**: ![Unique features](../mockups/png/29-unique-features.png)

**The idea:** Rook is a lineman. Beyond the relay masts, he can **restore substations and power lines** across the map, and **zones light back up**. At night the world map shows the lit areas spreading, which makes progress something you can *see*.

**How it works:**
- The grid is a **simple graph.** Substations are nodes and power lines are edges. Repairing a node (parts + a timed, noisy repair) and the broken edges between it and home powers a zone.
- **Powered zones get:**
  - **working streetlights:** lit corridors that slow and reveal zombies, giving safer night travel
  - **working gas pumps:** fuel for vehicles (§2.8)
  - **freezers and shops:** better loot and food storage
  - **electric fences and pumps** at outposts
  - **charging** for e-bikes and radios
- **Outages:** storms and Brutes can trip a line. These show up as radio events (§2.5) and are a reason to go back out.
- **Trade-off:** powered areas **hum and glow**, which draws curious zombies, and bright zones can pull a **Horde Tide** toward them (§7.2). Where to restore power is a real choice.

**Why it's distinctive:** it turns the setting's theme (*Last Light*) into a mechanic. It gives the open world a persistent, visible reward for exploring, and it ties together the radio, vehicles, base power and night defense.

**Three.js feasibility:** the graph sim is trivial. Only nearby lamps are real `PointLight`s (capped per tier). Distant lit areas are **emissive sprites and window glow**, so a whole lit town costs a few draw calls.

## 3. Base building

> Mockup **07 · Build mode** (Three.js render, dusk): ![Build mode](../mockups/png/07-build-mode.png)

### 3.1 How placement works
- A **1 m build grid** with **2 m wall segments** that **snap to sockets** on existing pieces. Placement is checked (no overlap, valid ground, within reach) before any cost is taken.
- Keys: **B** build mode, **R** rotate, **Shift** chain, **X** demolish (50% refund), **F** repair.
- Feedback: valid and invalid ghosts, cost, power cables and floodlight coverage. A **defense rating** and **weakest wall** readout tell you where the next horde will hit.
- **Maze safety (v2, from tower-defense):** a placement that would fully seal the base from its own gate is rejected. The pathing check runs in a worker.

### 3.2 Build categories
The categories are the same as v1: walls, gates, traps, light and power, food and water, stations, storage, decor. **Stations now process over time (v2):**

| Station | Turns… | Into… | Notes |
|---|---|---|---|
| Sawhorse | Logs | Planks | Planks are the main early building material |
| Scrap furnace | Scrap + fuel | Metal parts, nails | Mid-game. Wall tier 2+ needs it |
| Rain still | Rain / lake water | Clean water | Weather-dependent |
| Smoker / kitchen | Raw food | Meals (longer-lasting) | Meals give a short buff |
| Workbench I–III | Parts | Tools, weapons, traps | Tech gate (see §8) |
| Radio bench | Electronics | Mast parts, base level 4 | Ties into the relay objective |

Stations run on **real in-game time while you are out scavenging** (the "Stations working" panel in mockup 07). This creates a natural "come home to collect" rhythm.

### 3.3 Base levels and 3.4 outposts
> Mockup **30 · The whole base** and **31 · Island option**:
> ![Full base](../mockups/png/30-full-base.png)
> ![Island option](../mockups/png/31-island-option.png)

The safehouse goes from level 1 to 5. **v5: how big the base is.**

| Base level | Walled core | Wall segments (2 m) | What's typically inside |
|---|---|---|---|
| 1 | 20 × 16 m | 36 | Cabin, rain tank, 1 garden bed |
| 2 | 24 × 18 m | 42 | + workbench, generator |
| 3 | 26 × 22 m | 48 | + watchtower, bunkhouse (2 beds), **garage** |
| 4 | 28 × 24 m | 52 | + greenhouse, solar, 3rd bed, concrete walls |
| 5 | **32 × 28 m** (≈ 900 m²) | 60 | + second floor, roof radio mast, 4th bed, second tower |

- **Outside the walls:** fenced **fields** (about 14 × 18 m) to the east, and a **west gate and dock** on Mirror Lake. The whole home area is **about 70 × 40 m**, spanning the home tile and the lake shore. Rook walks across the walled core in about 8 seconds.
- **Every expansion means more wall to defend.** Going up a level is a real trade-off, not a free upgrade.
- **Outposts** stay small (**12 × 12 m**, 4 wall pieces). They're undefended and offer a bed, a stash and fast travel.
- **Island outpost (v5):** one is allowed, on Mirror Lake, after the first rowboat. Only the Drowned can reach it. The main home stays on land. An "island start" may come later as a Custom mode option.

---

### 3.5 Survivors (v3)
> Mockup **18 · Survivors and base upgrades**: ![Survivors](../mockups/png/18-survivors-base.png)

- **Up to 4 survivors** live at the compound. The number of **beds depends on base level**: 2 at level 3, 3 at level 4, 4 at level 5. Most are recruited from **distress calls** (§2.5). Some are found in signature sites.
- Each has **one clear role**:

| Role | Effect |
|---|---|
| Mechanic | Repairs walls overnight, so dawn damage is about 30% lower |
| Medic | Heals everyone at dawn and can cure infection |
| Cook | Meals use 25% less food and give a stamina buff |
| Guard | Mans the watchtower: earlier horde warnings, and shoots at night |
| Scavenger | Brings back a small random loot bundle each dawn |
| **Farmer (v4)** | Waters and weeds fields each day, +1 soil quality over time, runs the compost |
| **Fisher (v4)** | Checks fish traps and runs the smoker. With a boat at the dock, brings back a small catch |

**v4:** the **Mechanic** also maintains vehicles and boats parked at the base (slow passive repair).

- **Upkeep:** each survivor needs food and a bed and has a mood (steady, happy or low). A survivor whose needs go unmet works at half effect, but **never leaves or dies off-screen**. They can be **injured in a breach**, and the medic or bandages heal them.
- They **never go on runs.** Rook does all the exploring, so the core loop is unchanged. Survivors make the base feel alive and make losing a wall matter more.
- **AI:** the same behavior-tree setup (§7) with simple jobs: go to the workstation, work, eat, sleep, flee from a breach.

### 3.6 Base upgrades you can see (v3)
Every base level visibly changes the compound, so progress shows in the world:

| Level | Visual change |
|---|---|
| 1–2 | Fenced yard, then scrap walls |
| 3 | Porch, watchtower, 2 beds |
| 4 | Concrete walls, solar panels, 3rd bed |
| 5 | Second floor, radio mast on the roof, 4th bed |

Players can also **paint and decorate** the compound with decor from challenges and journal sets (§8.4–8.5).

## 4. Scavenging and resources

| Resource | Main sources | Main uses |
|---|---|---|
| **Scrap** | Cars, machinery, fences, scrap heaps | Walls, traps, weapons, repairs. Refined into metal parts |
| **Logs → planks** | Trees (axe), furniture, pallets | Early walls, fuel, arrows |
| **Stone** | Rocks (pickaxe) | Foundations, furnace, concrete (with sand) |
| **Nails / wire / cloth / tape** | Houses, hardware, furnace | The "glue" for most recipes |
| **Fuel** | Gas stops, cars (siphon) | Generator, vehicles, furnace, molotovs |
| **Food / water** | Houses, crops, fishing, rain | Survival meters, meals |
| **Medicine / electronics / blueprints** | Clinic, shops, masts, bosses | Healing, power, relay repairs, recipes |

| **Seeds (v4)** | Houses, farms, the trader, saved from harvests | Farming (§4.1) |
| **Fish / bait (v4)** | Rivers, lakes, coast, traps, compost worms | Food, bait, fertilizer, fish oil (§4.2) |
| **Vehicle and boat parts (v4)** | Wrecks, garages, shipyards, the trader | Vehicles and boats (§2.8–2.9) |

**Gathering rules (v2, from survival-crafting)**
- **Tool tiers gate nodes:** fists for brush, the crowbar for crates, car trunks and scrap, the axe for trees, the pickaxe for rocks and ore, the wrench for machinery. The wrong tool gives no yield or slow yield.
- **Weighted drop tables** apply per node and container.
- **Regrowth:** trees regrow and containers slowly restock, but there is always more out at the edge.
- **Refining before assembly** (logs → planks, scrap → parts) adds depth without adding more raw resource types.
- **Looting makes noise**, and backpack slots limit each trip, as in v1.

### 4.1 Farming (v4)
> Mockup **27 · Farming**: ![Farming](../mockups/png/27-farming.png)

Farming turns the existing garden beds and greenhouse into the **long-term food and resource backbone**, so later nights depend less on lucky scavenging.

**The loop:** **find or save seeds → plant → water → (fertilize) → harvest → save seeds.** That's five verbs and no fiddly sub-systems.

| Where | Pros | Cons |
|---|---|---|
| **Garden beds** (inside walls) | Safe | Small (6 plants each) |
| **Greenhouse** (inside) | Weatherproof, **grows in winter** (seasons, §9.1) | Costs glass; medium size |
| **Fields** (outside the walls) | Big yields (18–30 plants) | Can be **trampled at night** unless fenced, trapped or lit. Crows peck at them (Scout or a scarecrow chases them) |

**Crop management (kept light):**
- **Growth time** is counted in in-game days (2–8). Each crop has 4 visible stages.
- **Water** is a single 0–100% bar per plot. Rain fills it, heat drains it 1.5× faster, and you fill it with a **watering can**, a **sprinkler** (rain tank + pump; needs power), or the farmer survivor.
- **Soil quality** goes from ★ to ★★★ with **compost** (food scraps, fish guts, weeds). Each star gives +25% yield and slightly faster growth.
- **Weather:** rain waters fields, a storm can flatten tall crops, and frost kills anything outside the greenhouse in winter.

| Crop | Days | Water | Main output |
|---|---|---|---|
| Lettuce / radish | 2 | High | Quick food |
| Potato | 4 | Low | Filling food, stores well |
| Corn | 6 | Med | Food, animal feed |
| Pumpkin | 8 | Med | Big food. A pumpkin pile can act as a **horde lure** |
| Herbs | 5 | Low | Medicine (medic station) |
| Flax / cotton | 6 | Med | Cloth, rope, bandages |
| Sunflower / rapeseed | 7 | Med | Cooking oil and **biodiesel** (oil press → vehicles, boats, generator) |
| Wheat | 7 | Low | Bread, bait |

**Upgrades:** better hoe and watering can, compost bin, scarecrow, sprinkler, bigger greenhouse, **oil press**, seed storage.

**Connections:** food → survival meters and the cook's meals. Cloth → crafting. Biodiesel → vehicles, boats and the generator. Herbs → medicine. Fields → a new night-defense target (protecting crops matters). Seeds → trader goods. Weather and seasons change the plan.

**Three.js feasibility:** crops are **InstancedMeshes per crop type and stage** (4 stages × 8 crops = 32 instanced draws at most), with growth stored in a per-plot data grid. Wind sway shares the grass vertex shader. Fields far from the camera collapse to a textured slab (LOD).

### 4.2 Fishing (v4)
> Mockup **28 · Fishing**: ![Fishing](../mockups/png/28-fishing.png)

**How it works:** pick a spot → cast → wait for a bite → **reel with a single tension bar**: hold to reel, release to ease off, slack lets the fish escape, too tight snaps the line. A catch takes 5–20 s. A one-button **"quick fish"** accessibility option skips the bar at a small yield cost.

**v5 decision (Claude's recommendation, accepted):** keep it to **one tension bar**. Fish differ in how the bar behaves, not in new controls: big fish have a narrower sweet spot, trout dart (the marker jumps), and catfish pull steadily. There are no extra minigames and no button combos. It's easy to learn and still has some skill, and it's tuned at gate G3 after you've played it.

**Spots and species** (about 24 per map counting junk and treasure catches):
- **River:** trout, perch.
- **Lake:** perch, carp, rare golden carp.
- **Marsh:** catfish (night).
- **Coast:** mackerel.
- **Deep water (boat):** cod, halibut.
- **Junk and treasure:** message bottles (lore, §8.4), sealed cases (blueprints), tackle boxes.
- **Modifiers:** dawn and dusk +30%, rain +20%, and **fish shadows** mark good spots.

**Equipment:**

| Gear | Notes |
|---|---|
| Improvised rod → fiberglass rod → carbon rod | Line strength and cast distance |
| Bait | Worms (from compost), bread (wheat), fish chunks |
| Lures | Reusable; target predators |
| **Fish traps** | Passive. Placed in rivers, checked daily, like stations |
| **Cast net** | Boat only, bulk small fish |
| **Net winch** | Trawler only, a big haul |
| **Spear** | Silent in the shallows |

**Connections:**
- **Food:** raw fish, and the **smoker** makes it last.
- **Fish oil:** lamp fuel and trade goods.
- **Fish guts:** compost for farming.
- **Bait loop:** compost gives worms.
- **Boats** reach the rare species.
- **Journal:** the fish log and challenges.
- **Danger:** fishing is quiet, but shorelines draw wanderers, and **Drowned** lurk at night docks.

**Three.js feasibility:** the line is a catenary tube from the rod tip to the bobber. Ripples are decals, fish shadows are a few instanced quads under the water plane, and the bite is a sim event. Almost no extra render cost.


---

## 5. Survival mechanics

| Meter | Drains from | Restored by | Consequence (v2: graded) |
|---|---|---|---|
| **Health** | Hits, falls, fire, toxins, empty needs | Fed and safe regen, bandages, sleep | Death: your **backpack drops where you fell** and you wake at home. Go back to recover it |
| **Stamina** | Sprint, swings, dodges | Rest, food | You can't sprint or dodge, and swings are slower |
| **Food** | Time, **faster when active or cold** | Eating (meals give a buff) | Warning at 25% → stamina regen stops → slow health loss |
| **Water** | Time (**faster than food, faster in heat**) | Drinking | Warning → same as food, but sooner |
| **Map rule** | Cold, heat, wetness, toxins | Fire, clothes, shade, masks | Warning → slow health loss |

- **Never instant death from a need.** There is always a visible warning (the amber "!" on the vital, mockup 06), then slow damage over time, leaving room to recover.
- **Regen only when fed and safe**, which rewards going home.
- **Stealth (v2):** crouch halves your noise (it uses Rook's *Stealth* stat). You can do **silent takedowns** on zombies that haven't noticed you, but not on Brutes.
- **Noise** and **light** are world systems, as in v1.

---

### 5.1 Companion: Scout the dog (v3)
> Mockup **17 · Dog companion**: ![Dog](../mockups/png/17-dog-companion.png)

- Rook finds **Scout** (placeholder name) on **day 2**. A **command wheel** (Q) has Follow, Stay, Guard, Lure and Fetch.

| Skill | What Scout does |
|---|---|
| **Nose** | Marks loot within ~15 m and reveals hidden Crawlers (a soft counter to them) |
| **Guard** | At night he barks toward the **weakest or most attacked wall**, which acts as an early-warning HUD |
| **Lure** | Pulls 1–3 zombies away, then runs back to Rook |
| **Fetch** | Brings back a small item from nearby containers |

- **Bond** levels up as Scout is fed and used, improving his range and speed. He eats from the base food supply.
- **Scout never dies.** When badly hurt he limps home and recovers by the next dawn. This keeps the game fair for a broad audience and avoids "the dog died" rage-quits.
- **Cost:** low. Scout reuses the zombie AI framework (behavior tree plus steering) and one quadruped rig.

### 5.2 Weather that changes play (v3)
> Mockup **20 · Weather**: ![Weather](../mockups/png/20-weather.png)

| Weather | Gameplay effect | Look |
|---|---|---|
| **Rain** | Your noise −30% (easier sneaking), zombie sight −25%, rain tanks fill, fire can't spread, you get wet so warmth drains faster | Rain streaks, puddles, overcast light |
| **Fog** | Zombie and player sight both drop sharply, and hordes creep in closer before you see them | Dense fog, muted colors |
| **Storm** | Like rain, plus lightning can knock out a **floodlight without a lightning rod**, and thunder masks gunshots | Flashes, wind on vegetation |
| **Heat** | Water drains ×1.5, and noon is better spent at home | Bright, bleached grade |
| **Clear** | Baseline | — |

The weather comes from a seeded 5-day forecast that the radio shows. It costs little because the fog, lighting presets and instanced rain are already part of the renderer (§10.3).

## 6. Combat and weapons

**Feel:** weighty and readable. Combat is not a twitch shooter. Swing arcs cost stamina, dodge has short invulnerability frames, hits have knockback and damage numbers.

**Feedback tiers (v2, from game-feel).** All "juice" comes from three presets so the whole game stays proportional:

| Tier | Camera shake (trauma) | Hit-stop | Particles | Used for |
|---|---|---|---|---|
| Small | 0.1–0.2 | none | 0–4 | Footsteps, pickups, UI |
| Medium | 0.3–0.5 | 0.04–0.06 s | 6–12 | Normal hits, prying open, landing |
| Large | 0.7–1.0 | 0.10–0.15 s | 20–40 | Brute hits, wall breach, explosion, boss |

- The camera shakes, never the character's body. Shake uses smooth noise with decaying trauma. Hit-stop happens **once per impact** and runs on real time.
- **Input buffering:** an attack or dodge pressed about 120 ms early still fires, and input is never blocked by feedback effects.
- Accessibility: **reduce screen shake**, **reduce flashing**, and toggle damage numbers.

The weapon table is unchanged from v1 (blunt, edged, quiet ranged, loud ranged, throwables, tools), with durability and mods. **v2 note:** guns stay rare and loud. The best answer to a crowd is the base, not a firearm.

---

## 7. Zombies, hordes and AI

> Mockups **10 · Threats** and **14 · Night defense** (Three.js renders):
> ![Threats](../mockups/png/10-threats.png)
> ![Night defense](../mockups/png/14-night-defense.png)

The roster is unchanged from v1: Walker, Runner, Brute, Crawler, Screamer, Bloater, map variants, and the horde boss. v2 shows them as grounded low-poly models (mockup 10). Kills can show blood, set by the gore setting (mockup 16), with no dismemberment.

**AI architecture (v2, from game-ai and behavior-trees/utility AI)**
- **Decision is separate from motion.** The decision layer produces an *intent* (target, action). Flow fields and steering turn that into movement.
- **Behavior tree per archetype**, with a **blackboard** per agent. For example: `Selector[ Stunned?, Sequence[ CanSee(target) → Chase → Attack ], Investigate(noise), Wander ]`. Multi-frame actions return *Running*.
- **Utility scoring picks targets:** each zombie scores candidates (player, noise source, wall segment, light) on 0–1 response curves. Examples are distance, wall HP, light level and noise age. **Hysteresis** stops them from flip-flopping. Different weights per type produce the behavior: Runners favor gaps, Brutes favor gates, Walkers favor the nearest wall.
- **Tick rates:** decisions run at 5–10 Hz with staggered agents. Movement runs on the 20 Hz sim tick.
- **Flow fields for crowds:** one field per shared target, computed in a worker, so cost does not grow with crowd size. A **stuck timer** forces a repath or a state change.
- **Hordes** are map-level entities that drift toward noise and toward your base at night. They show on the map once spotted.
- **Night director:** it builds waves from the night number, your defense rating, recent noise and map modifiers, following the sawtooth. It **targets the weakest wall**, and its forecast is shown at dusk.
- **Wave math (from tower-defense):** HP grows about **1.1–1.15× per night**, and the type mix forces different counters. A dev-only "can this wall hold?" check (defense output × time in range vs. the wave's HP) guides tuning.

### 7.1 Zombies that change over time (v3)
- From about **night 15**, walkers bolt on **scrap armor**. They take reduced damage from blades, so blunt weapons and fire work best.
- From about **night 20**, **Screamers travel in packs of three**.
- From about **night 25**, the horde boss can bring **escorts**.
- Each change is announced on the radio the night before (a telegraph, §1). The late game keeps changing without new maps.

**Environmental threats** are the same as v1 (storms, fog, cold, heat, fire and toxic zones), and weather now affects gameplay (§5.2).

---

### 7.2 Unique feature B: Horde Tides (v4)
> Mockup **29 · Unique features** (right panel)

**The idea:** a few **huge migrating hordes** (100–300 zombies) roam the map like weather fronts. You can't kill a tide, but you can **steer** it.

**How it works:**
- Each tide is **one abstract entity** on the tile graph, with a size, heading and speed (about 2 tiles per day). The radio and watchtower forecast its path.
- **Steering tools:**
  - **lures:** car alarms, firework rockets, a looping radio, a boat horn, a pumpkin pile
  - **terrain:** rivers stop tides and bridges funnel them
  - **blowing a bridge** (a demolition charge) to cut a route
  - **powered zones** (§2.10), which pull tides toward the light
- **What you can do with a tide:**
  - pull it **away from home** before a Big Night
  - drive it **through a town** so it moves on and the town's zombies scatter (good looting next day)
  - **trap it** across the river from you
- **The risk** is misjudging it: a tide you lured can turn toward your home or outpost.

**Why it's distinctive:** it turns the horde from a wave you endure into a **force you can play with**. It's strategic and spectacular, and it uses systems we already have (noise, light, water, the radio and vehicles).

**Three.js feasibility:** a tide is simulated per zombie **only near the player**, as a stream of VAT-instanced zombies along a flow field (§10.3). Far away it's a single map entity. The cost is about the same as a big night wave.

## 8. Crafting and progression

> Mockups **08 · Inventory and crafting** and **11 · Dawn and progression**:
> ![Inventory](../mockups/png/08-inventory-crafting.png)
> ![Dawn](../mockups/png/11-dawn-progression.png)

### 8.1 Crafting (v2 refinements)
- **A tech DAG, not a flat list.** Tech nodes (Basic tools → Workbench I → Metalworking → Electrics → Radio) unlock stations, and stations unlock recipes. Each tier opens a new resource tier.
- **v4 stations added to the DAG:** **Garage** (base level 3, after Workbench I), **Dock** (Basic tools), **Shipyard** (claimed location + Metalworking), **Compost bin** and **Oil press** (Farming tech), **Smoker** (already present; now also smokes fish), **Fish cleaning table** (bait and oil).
- **Multi-step chains:** logs → planks → wall, and scrap + fuel → metal parts → spiked wall.
- **Atomic crafting:** first check the inputs, the station and the result space (counting the slots the inputs free up), then take all the inputs and add the output. A craft never half-fails.
- Clear have/need states, missing parts in red, and **"Track on map"** (mockup 08).

### 8.2 Progression layers
These are unchanged from v1: character XP and 4 skill trees, blueprints, base level, map progress, and account-wide carry-over of skills, blueprints and cosmetics.

### 8.3 Difficulty curve
Difficulty scales with the **night number** and **explored ring**, not your level. It follows the sawtooth with Big Nights every 7th night (§1). New threats arrive roughly when you unlock their counter.

---

### 8.4 Journal and lore (v3)
> Mockup **22 · Journal and challenges**: ![Journal](../mockups/png/22-journal-challenges.png)

- About **40 notes, photos and tapes per map**, found in houses and signature sites, tell what happened in that place. They are **optional**, and there are no cutscenes.
- **Some notes are clues** that put a marker on the map, such as "under the old well," leading to **hidden stashes**.
- **Completing a set** gives XP and a **decor item** for the compound.
- **Rook's own lineman logbook** fills in automatically as you repair masts.

### 8.5 Daily and weekly challenges (v3)
- **3 dailies and 2 weeklies,** for example "Pry open 10 car trunks", "Survive a night with no guns", "Hold a Big Night with no breach".
- **Rewards are cosmetic only:** paint, badges, signs and Scout's bandanas. They never give power.
- They work **offline**: challenges come from the date as a seed, so no server is needed at 1.0.

## 9. Multiple maps

> Mockup **09 · Maps** (map tiles rendered in Three.js): ![Maps](../mockups/png/09-maps.png)

Unchanged in structure: every map keeps the same loop and changes **one rule**, adds **one signature zombie and hazard**, and has **its own tile kit**.

| Map | Biome | Twist | Signature threat | Difficulty |
|---|---|---|---|---|
| **Pinewood Hollow** | Countryside | Farming and relay masts (baseline) | Brute · thunderstorms | Starter |
| **Harbor City** | Downtown, docks | Verticality: rooftop bases, ziplines | Screamer · smoke and fire | ●●●○ |
| **Frostline Pass** | Mountains | Warmth meter, blizzards | Frostbitten · whiteouts | ●●●○ |
| **Saltmarsh Bayou** | Wetlands | Rising water, boats, stilt bases | Bloater · thick fog | ●●○○ |
| **Dust Basin** | Desert | Water scarcity, heat, solar power | Burrower · sandstorms | ●●●● |

**v2:** each map also gets its own **lighting preset and fog color** (the same rig with a different mood), as the biome tiles in mockup 09 show. Other ideas still on the list: Quarantine Zone, Island Chain, community seeds. Survivor NPCs are now in 1.0 (§3.5).

### 9.1 Post-launch updates (v3)
> Mockup **23 · Long game and after launch**: ![Long game](../mockups/png/23-long-game.png)

| Update | What it adds | Notes |
|---|---|---|
| **Co-op (2 players)** | **Jess** (placeholder name), Rook's partner, specializes in **medic and ranged** while Rook is engineer and melee. Drop-in online co-op with a shared base and split loot | Uses the command-driven sim that can run on a server (§10.8). Needs an authoritative server (e.g. Colyseus) |
| **Seasons** | Each season lasts about 10 nights. **Spring** brings mud and more zombies, **summer** crop booms, **autumn** the harvest and fog, **winter** the warmth rule and no crops | Optional in Custom and on by default in Endless. Reuses the lighting and biome presets |
| **Hard mode + leaderboards** | One life (permadeath), no rescue, harsher scarcity. **Weekly seeded runs** with a shared map and weather, ranked by nights survived | Leaderboards need a small backend. Anti-cheat is limited to submitting replays of the seeded run |

---

## 10. Technical architecture (browser, Three.js)

### 10.1 Stack (v2: confirmed)
| Concern | Choice | Notes from the skills |
|---|---|---|
| Engine / renderer | **Three.js r186, `WebGLRenderer` (WebGL 2)** | WebGL is the compatibility default. `WebGPURenderer` is an opt-in experiment only, because it needs TSL node materials. Our custom effects (wind, fog-of-war, VAT) use `onBeforeCompile`, so we stay on WebGL for 1.0 and port to TSL later if needed |
| Language / build | **TypeScript + Vite**, `three` from npm | Bundler resolves `three` and `three/addons/…`. Code is split per map pack |
| Loop | `renderer.setAnimationLoop` + `THREE.Timer` (not the deprecated `Clock`) | Clamp `dt` to [0, 0.1] s, a **fixed 20 Hz sim** with an accumulator, and render interpolation. Pause the loop on hidden tabs |
| Camera | `PerspectiveCamera`, ~26–30° FOV, ~50° pitch, fixed 45° yaw | "Isometric feel" with real depth. An `OrthographicCamera` is kept for the map screen. Tight near/far planes |
| Assets | **glTF 2.0 / GLB** + **meshopt**. Textures as **KTX2** | Validate with `gltf-transform validate` in CI. Collision is simple proxies, never render meshes |
| Simulation | **ECS (bitECS)** on typed arrays | Decision logic separate from motion (§7) |
| Workers | Flow fields, nav rebuilds, tile decode, siege sim | Keep the main thread for rendering and input |
| UI | **DOM overlay (Preact)**, anchored, screen stack, event-driven | §11.4 |
| Audio | Web Audio (Howler), buses, adaptive layers | §11.5 |
| Saves | IndexedDB, versioned, atomic, backup slot | §10.6 |
| Tests | Vitest (sim), Playwright (smoke + **perf scenes**) | Budgets enforced (§10.4) |

### 10.2 High-level architecture

```mermaid
flowchart LR
  subgraph Main["Main thread"]
    Input["Input actions (keyboard, mouse, touch, gamepad)"] --> Sim
    Sim["Simulation (ECS, fixed 20 Hz)<br/>movement · combat · survival · building · noise and light grid · AI intents"] --> Bridge["Render bridge<br/>interpolation · pooling"]
    Bridge --> R["Three.js r186 renderer<br/>InstancedMesh / BatchedMesh · VAT hordes · sun + spot shadows · fog"]
    Sim --> Bus[Event bus] --> UI["DOM HUD (Preact, screen stack)"]
    Bus --> Audio["Web Audio buses + adaptive music"]
  end
  subgraph Workers["Web Workers"]
    Path["Flow fields · nav grid · maze check"]
    Stream["Tile loader · glTF/KTX2 decode"]
    Siege["Away-from-base siege sim"]
  end
  Sim <--> Path
  Stream --> Sim
  Stream --> R
  Sim <--> Siege
  Sim <--> Save[("IndexedDB · versioned saves + backup")]
  CDN[("CDN: core bundle + per-map packs")] --> Stream
```

### 10.3 Rendering: stylized realism on a budget
| Element | Technique | Low-end fallback |
|---|---|---|
| Materials | `MeshStandardMaterial`, **flat shading**, **vertex colors** for base color. A shared **512² grayscale detail atlas** (wood grain, concrete, fabric, rust; KTX2) multiplied in for a touch of realism. Few unique materials, so draw calls stay low | Detail atlas off |
| Key light | One shadowed `DirectionalLight` sun, with the **shadow frustum fitted to the view** around the player (the camera is fixed, so one tight cascade is enough). PCF soft shadows. Bias and normalBias tuned | **Blob shadows** under characters, no shadow map |
| Fill | `HemisphereLight` with sky and ground colors per time of day. Optional PMREM `RoomEnvironment` for metal and glass | Hemisphere only |
| Night | Cool moonlight, **floodlights as `SpotLight`s**. Only the 2 nearest cast shadows. Additive cone meshes for fake volumetric beams. Emissive windows, few point lights | Beams off, unshadowed spots |
| Atmosphere | Linear fog per biome and time of day. ACES (or AgX) tone mapping. Exposure and color grade per phase | Same (cheap) |
| Ambient occlusion | **GTAO** pass (`EffectComposer` → `GTAOPass` → `OutputPass`), plus **baked vertex AO** on static props | Baked AO only |
| Terrain | Per-tile low-poly heightmap with per-face vertex colors and noise-blended ground types. Roads and paths are decal meshes | Same |
| Vegetation | **Instanced** grass tufts and trees with vertex-shader wind sway. Distance fade and LOD | Grass off, fewer trees |
| Water (v4) | Per-tile plane, vertex waves, depth tint from a baked texture, shore foam from a baked distance field, Fresnel + env-map reflection; rivers as flow-mapped splines | Flat color, no foam |
| Vehicles and boats (v4) | Arcade raycast suspension (vehicles) and 4-point buoyancy on the shared wave function (boats). No physics engine. Part meshes swap on one atlas material | Same |
| Crops (v4) | InstancedMesh per crop type and stage, shared wind sway, LOD to slabs far away | Far fields as slabs only |
| Hordes | **Vertex Animation Textures (VAT):** skinned clips baked to textures, drawn with `InstancedMesh`, so 300+ animated zombies cost a few draw calls. The nearest ~16 use real `SkinnedMesh` + `AnimationMixer` with cross-fades | VAT for all, lower frame rate on far ones |
| Characters | Low-poly, about 7 heads tall, 800–1,500 tris, one shared humanoid rig. Clips: idle, walk, run, swing, hit, dodge, pry, build, death | Same |
| Interiors | Roof and upper-floor **cut-away** plus a dithered fade of walls between the camera and Rook | Same |
| Resolution | Start at a render scale of **1.25–1.5** on desktop. **Adaptive scale** in 0.25 steps based on sustained frame time, with cooldown and hysteresis, never above the device ratio | Floor of 0.6 |

### 10.4 Quality tiers and budgets

> Mockup **15 · Quality tiers** (the same scene rendered per tier): ![Tiers](../mockups/png/15-quality-tiers.png)

| Budget (placeholder) | Low | Medium (default) | High |
|---|---|---|---|
| Target | 30 fps, old laptops and budget phones | 60 fps iGPU / 30 fps mid phones | 60 fps desktop GPU |
| Draw calls | < 80 | < 150 | < 250 |
| Triangles on screen | < 100k | < 250k | < 500k |
| Shadow map | none (blob) | 1024² sun | 2048² sun + 2 spot |
| Post | none | tone map | GTAO + tone map |
| JS heap / GPU memory | < 200 MB / < 256 MB | < 300 / < 512 MB | < 400 / < 1 GB |
| First load (core + Pinewood) | < 15 MB, playable in < 10 s on broadband | same | same |

**Workflow (from performance-optimization):** set the target → reproduce a worst-case scene → **profile before changing anything** (CPU vs GPU split) → fix the single biggest cost, preferring algorithmic wins → re-measure → lock it in with a budget. **Perf scenes run in CI per tier** (draw calls, triangles, frame time). Object **pools** cover zombies, projectiles, particles, damage numbers and audio one-shots. **Dispose** of geometry, materials, textures and render targets when tiles unload.

### 10.5 World streaming and simulation
This is the same as v1: an active 3 × 3 ring, a near 5 × 5 ring, a data-only far ring, merged static geometry per tile, and recycled tiles. **v2:** the low tier uses a 3 × 3 view distance. Collision is grid-based (circles against AABBs). Flow fields and incremental nav rebuilds run in workers. Content is data-driven JSON/TS with schema validation.

### 10.6 Saves (v2: following save-systems)
- Save **data, not objects**, with a `version` field in every save and **migrations** up to the current version.
- **Atomic writes:** a single IndexedDB transaction writes the new save, and the **last good save is kept as a backup** to fall back to if parsing fails.
- **Incremental saves:** only changed tiles and structures. Autosave at safe moments (sleeping, dawn, entering an outpost), **never mid-combat**, in a slot separate from manual saves.
- Export/import save files, `navigator.storage.persist()`, and optional cloud saves after launch.
- CI test: load a save from the previous version.

### 10.7 Input (v2: following input-systems)
- **Actions, not keys.** Gameplay asks whether `attack` was pressed. Bindings are data, per device.
- Edge versus held input is read correctly. Stick deadzones. **Input buffering** for attack and dodge.
- Rebinding UI with conflict detection and reset. UI button prompts follow the last-used device.

### 10.8 Ready for multiplayer later, and 10.9 deployment
These are unchanged from v1: a command-driven sim that can later run on a server, a static CDN, our own site, itch.io (with **butler in CI**), web portals, and an optional desktop wrapper.

### 10.10 Development workflow with agent skills (v2)
During development the team installs the *awesome-gamedev-agent-skills* **router** plus the `threejs-*` and discipline skills, so coding agents follow the same patterns as this plan. They are pinned to r186. Each **Phase 0 spike** follows the *prototype-fast* rule: **one question, a time limit, throwaway code, and kill criteria decided up front**.

---

## 11. UI/UX and visual direction

> Mockups **13 · Visual target**, **06 · Exploration HUD** and **12 · Mobile**:
> ![Visual target](../mockups/png/13-visual-target.png)
> ![HUD](../mockups/png/06-exploration-hud.png)
> ![Mobile](../mockups/png/12-mobile.png)

### 11.1 Visual direction (v2)
**Stylized realism, low-poly at heart.** The handoff's faceted shapes and palette remain the base. v2 adds **real lighting** (sun, shadows, AO, fog, practical lights), **grounded proportions** (characters about 7 heads tall instead of blocky), **weathered materials** (rust, grime, boarded windows, siding), and **environmental clutter** (wires, poles, debris, cars, crates) so places feel lived-in.

**Reference policy: *Last Day on Earth: Survival*.** Following the art-direction skill, we turn the reference into concrete properties rather than copying it:

| We take (genre conventions and properties) | We don't take |
|---|---|
| A high 3/4 perspective survival camera close to the player | Its characters, names, locations or story |
| Grounded, desaturated, earthy palettes with warm/cool contrast | Its UI layout, icons or menus |
| Real-time sun shadows and genuinely dark nights | Any of its assets, models or textures |
| Dense, weathered environments (cars, fences, wires, debris) | Dismemberment or shock-horror content |
| Roof cut-away interiors, visible crafting stations, durability | Energy timers, pay-to-skip or other monetization patterns |

**The visual system** (it is a contract, and every asset is judged against it at gameplay scale):

| Axis | Rule |
|---|---|
| Shape | Chamfered low-poly. 300–1,500 tris per prop, 800–1,500 per character. Silhouettes must read from the gameplay camera |
| Value | 3 bands: ground mid, built structures light, threats dark. Checked in grayscale |
| Color roles | Grass and wood are life and shelter, concrete is defense, asphalt is ruin. **Orange = Rook, loot cues and the primary action only.** Warm yellow light = safety. Desaturated green skin = threat |
| Light | Day: a warm sun with cool shadows. Dusk: long warm shadows. Night: cool moonlight with warm practical lights (light = safety) |
| Detail | Dense around points of interest and paths, sparse in open ground. Nothing that disappears at gameplay zoom |
| Edges | No outlines. Form comes from flat-shaded facets, AO and shadow |
| Motion | Weighty and restrained. Zombies sway, Rook is snappy. Eased tweens for UI |
| Content | Blood sprays and pools on kills (setting: Off / Low / Full, default Full with a first-launch warning). No dismemberment or gibs. Pools fade after a while |

**Per-map mood:** each map changes the sun, fog and grading (mockup 09). The UI palette stays constant across maps.

**Style clarification (v5):** the game itself uses the **realistic + stylized v3 look in a continuous open world** (mockups 16 and 33). There are no floating islands or tile edges in play. The floating-island diorama look (mockups 02, 05 and 32) appears only on the **world map screen and in menus** as a stylized overview.

**✅ Chosen look (decided): mockup 16** (`mockups/png/16-style-sample-v3.png`). It is realistic + stylized low-poly, with smooth-shaded characters, subtle surface grain, golden-hour light, blood on kills, the perspective camera and the dark HUD with a Light/Dark setting. This is the visual target for development (gate G0). Mockups 34 (more realistic textures) and 35 (detailed Rook model) were explored and are **not** the chosen direction. **Characters keep the mockup-16 design.** Both mockups are kept only as references for possible later polish.

**Explored, not chosen. Realism upgrade (v5, mockup 34):** the High tier can go further toward realism with:
- **CC0 PBR textures** (Poly Haven) with normal and roughness maps at real-world scale, delivered as KTX2
- **HDRI sky lighting**, alpha-card grass and foliage, and smooth shading on rounded shapes
- softer shadows with GTAO
- a post chain of bloom, color grade, vignette, grain and SMAA

Medium drops bloom, grain and AO and uses half-size textures. Low keeps the flat-color look. **The biggest remaining step is modeled, rigged characters and props** (glTF, one shared humanoid rig), which replace the procedural placeholders during M3–M4.

### 11.2 HUD (v2)
- In-game HUD panels switch from white to **dark translucent glass pills** (`rgba(24,30,27,.78)`). The shapes, Outfit font and orange accent are the same. This keeps them readable over bright day scenes and dark nights alike (mockups 06, 07, 14, 12).
- **HUD theme setting (v3):** Dark is the default and **Light** is optional. There's also an opacity slider and an optional automatic mode (light by day, dark at night), all in Quick settings (mockup 16).
- **Menus** (inventory, crafting, dawn report, map) keep the off-white "paper" style from the original deck (mockups 08, 11, 05), which separates "the world" from "planning".
- The layout is the same as v1 (vitals top-left, clock top-center, minimap and objectives top-right, quickbar bottom-left, actions bottom-right). New elements: **vital warning states**, a **stance indicator**, a **base status panel** and a **next-wave card** at night, a **wall HP tag** at breaches, and **off-screen threat callouts**.

### 11.3 Mockup index
| # | Mockup | Shows | v2 |
|---|---|---|---|
| 01–04 | Original deck | Character, compound, night gameplay, loop | Reference |
| 05 | World map | Tile-based open world, fog, POIs, masts | Unchanged (map-screen style) |
| 06 | Exploration HUD | Daytime run, vitals with warning, noise ring, pry prompt, crouch | **Re-rendered in Three.js** |
| 07 | Build mode | Grid, socket-snapped ghost wall, cables, light coverage, working stations | **Re-rendered in Three.js** |
| 08 | Inventory and crafting | Equipment, backpack, stash, tech-gated recipes, atomic crafting states | Rook preview and background updated |
| 09 | Multiple maps | Five biomes, each with twist, threat and mood | **Map tiles rendered in Three.js** |
| 10 | Threats | Eight zombie types with counters, six hazards | **Portraits rendered in Three.js** |
| 11 | Dawn and progression | Night report, XP, skill trees, unlocks | Unchanged |
| 12 | Mobile | Landscape touch layout over a medium-tier night render | **Updated** |
| 13 | Visual target | Hero render, palette roles, visual system, reference translation | **New** |
| 14 | Night defense | Breach fight, floodlights, base status, next-wave telegraph, bell | **New** (successor to 03) |
| 15 | Quality tiers | The same scene at Low, Medium and High, with budgets | **New** |
| 16 | v3 style sample | More realistic look, blood on kill, perspective camera, Dark/Light HUD setting | **✅ Chosen look** |
| 17 | Dog companion | Scout on guard at a night breach, the command wheel, his warnings | **New (v3)** |
| 18 | Survivors and base upgrades | Survivors at their jobs, the roster, base-level visuals | **New (v3)** |
| 19 | Radio and trader | Daily radio events, the trader's cart and trades | **New (v3)** |
| 20 | Weather | Rain sneaking, weather effects, the 5-day forecast | **New (v3)** |
| 21 | Photo mode | Free camera, filters, time of day, capture | **New (v3)** |
| 22 | Journal and challenges | A lore note that reveals a stash, daily and weekly challenges | **New (v3)** |
| 23 | Long game and after launch | Zombies that change, co-op, seasons, hard mode, the "won't add" list | **New (v3)** |
| 24 | Waterways | Coast, river with a broken bridge, lighthouse isle, dock, boats, Drowned, boat HUD | **New (v4)** |
| 25 | Vehicles and garage | Pickup on the lift, part slots, stats, roster, fuel | **New (v4)** |
| 26 | Shipyard | Four boat types, upgrades, what water unlocks | **New (v4)** |
| 27 | Farming | Fields inside and outside the walls, crop stages, plot panel, almanac | **New (v4)** |
| 28 | Fishing | Dawn river fishing, tension bar, tackle, fish log, trap | **New (v4)** |
| 29 | Unique features | Rekindle the Grid (lit corridors) and Horde Tides (steering map) | **New (v4)** |
| 30 | The whole base | Fully built home at level 5, numbered layout, sizes, level growth | **New (v5)** |
| 31 | Island option | Island outpost render, a to-scale size comparison, options | **New (v5)** |
| 32 | Full base, original style | The same level-5 base as a floating diorama. **Map screen and menus only** | **New (v5)** |
| 33 | Full base, game style | The same base in the chosen realistic v3 look, inside the continuous open world | **New (v5)** |
| 34 | Realism sample | The mockup-16 scene with real PBR textures, HDRI sky light, alpha foliage and a camera-like post chain | Explored, not chosen |
| 35 | Rook character model | A detailed, rounded Rook (no boxy parts) in the mockup-16 look: hero shot, turnaround, before/after, gameplay zoom | Explored, not chosen. Characters stay as in mockup 16 |

### 11.4 UI engineering (v2: following game-ui-ux)
Anchors and containers, never absolute pixels. A reference-resolution scaling policy. **Safe-area insets.** A **screen stack** (push/pop for pause, inventory and map). The HUD **subscribes to events** (`health_changed`, `wave_started`) and does not poll state. **Full gamepad and keyboard focus navigation.** Verified at 16:9, 21:9, 4:3 and phone landscape.

### 11.5 Audio (v2: following audio-design)
Buses: `Master ← Music, SFX, Ambience, UI, Voice`. Volume is handled in dB. Loudness targets are about **−24 LUFS on desktop and −18 LUFS on mobile**, with peaks at or below −1 dBTP. **Ducking** lowers the music under alarms and Screamer shrieks. **Adaptive music** uses vertical stems (calm, tension, combat) driven by a smoothed 0–1 threat value with hysteresis, and changes sections on bar boundaries. Repeated SFX get pitch and volume variation and sample pools. The *gameplay* noise system stays separate from audio.

### 11.6 Photo mode (v3)
Press **P** to pause and frame a shot. The controls are a free camera, zoom, tilt, depth of field, time of day, filters (Film, Mono, Warm, Cold, Night vision), Rook's pose, hiding the HUD and characters, and an optional frame and logo. Shots are saved as PNG. It's nearly free to build because the scenes are already lit, and it gives players something to share (mockup 21).


---

## 12. Development roadmap (v5: milestones and batches, built by Claude)

> The full coding plan is in **[`BUILD_PLAN.md`](BUILD_PLAN_v5.md)**: batch workflow, code structure, rules, the full batch list, and what's needed from you.

**How it works:** the game is built in **about 51 small batches**. Each one fits in one session, ends with passing tests and a **playable browser build**, and is one pull request. Batches are grouped into **milestones**, and each milestone ends with a **gate** where you play and decide go / fix / change.

| Milestone | Batches | What you can try at the gate |
|---|---|---|
| **M0 · Foundations** | B01–B04 | A lit scene that looks like mockup 16, plus the 300-zombie crowd test on your devices |
| **M1 · Core fight** | B05–B09 | Move, fight, blood, one night wave at a wall, the HUD with the Dark/Light theme. **Is it fun?** |
| **M2 · The loop** | B10–B16 | Day/night, scavenging, survival, building, crafting, dawn report, saves |
| **M3 · Vertical slice** | B17–B24 | Home + 2 tiles, Brute and traps, Scout, radio, garden farming, lake/river and fishing, audio |
| **M4 · World and travel** | B25–B33 | Full Pinewood Hollow, the map, coast and marsh, vehicles, boats, outposts, relay masts + Final Night |
| **M5 · Depth** | B34–B43 | Survivors, trader, full farming and fishing, weather, Rekindle the Grid, Horde Tides, more zombies, sites, shipyard |
| **M6 · Polish and launch** | B44–B51 | Harbor City, journal, challenges, photo mode, mobile, accessibility, balance, perf, release |
| Post-launch | — | Seasons, hard mode + leaderboards, maps 3–5, co-op |

**Time:** it depends mostly on review speed. At about 3 batches a week, that's roughly **4–5 months to launch**. At 1 a week, it's about a year. Add 15–25% for changes from gate feedback. These are estimates, tracked in `docs/PROGRESS.md` as we go. The old team-and-months table (17–19 months for a hired team) is kept here for comparison only.

**If scope must shrink**, features sit behind flags and are cut in this order: photo mode → journal → challenges → trader → trawler and deep sea → van and armored truck.

---

## 13. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Scope: open world + several maps | High | One map first. Maps share 90% of the systems. Graybox fun test before any art |
| Exploration weakens base-defense tension | Med | Nights pull you home, the siege sim runs while you are away, stations reward coming back |
| **Realism vs performance (v2)** | High | Tiers from day one. Vertex color + small atlas instead of big textures. VAT hordes. One tight shadow cascade. Per-tier perf scenes in CI |
| **The look drifts or becomes a copy of the reference (v2)** | Med | Art-direction brief, an approved visual target, asset families made from it, a **"we don't take"** list, provenance recorded in the manifest |
| Browser perf with hordes / mobile Safari memory | High / Med | Instancing, AI LOD, workers, heap budgets, dispose on unload, frequent safe autosaves |
| Save loss | Med | Atomic writes, a backup slot, persisted storage, export/import |
| Art throughput | Med–High | A modular prop kit, tile kits from parts, glTF pipeline checks, 1.5 artists |
| Too many meters | Low–Med | Graded consequences, warnings before harm, regen when fed and safe |
| **Physics and water feel in the browser (v4)** | Med | Arcade raycast vehicles and analytic buoyancy instead of a physics engine. An early Phase 0 spike: "does driving and boating feel good at 20 Hz?" |
| **Water rendering cost (v4)** | Med | No planar reflections, baked depth and foam, flat-plane fallback on Low |
| **Feature creep (v3)** | High | The "won't add" list (§0). Every new feature must feed the core loop. The cut order is in §12. Post-launch items stay post-launch |
| **Companion or survivor AI looks dumb (v3)** | Med | Same behavior-tree framework as the zombies, simple jobs, clear feedback (barks, callouts), Scout can't die |
| **Blood setting and age ratings (v3)** | Med | Gore setting (Off/Low/Full), a content warning on first launch, a parent lock, no dismemberment. Portals may require "Low" by default |

---

## 14. Decisions needed from you (review checklist)

**New in v2**
1. **Visual target:** does mockup 13 (with 06, 07 and 14) capture the "low-poly with a touch of realism" you want? Should it be **more realistic** (more textures, softer shading) or **more stylized** (closer to the original deck)?
2. **Tone:** ~~no gore~~ → **answered in v3:** blood on kills, adjustable in settings, no dismemberment.
3. **In-game HUD:** keep the new **dark glass HUD** (recommended for readability over realistic lighting), or the original **white pills**?
4. **Camera:** a perspective "isometric feel" (recommended, adds depth and realism), or a true orthographic isometric view?
5. **Low-end floor:** what is the oldest device we must support at 30 fps? This sets the Low tier.

**Feedback on v2 (sample in mockup 16, pending your call):** a more realistic look *(sample shown)*; blood allowed on kills *(sample uses sprays and pools with an Off/Low/Full setting and no dismemberment)*; **dark HUD kept** with a player-selectable **Dark/Light theme**; **slight-perspective camera** accepted; the low-end device floor will be decided later.

**Answered in v5**
- **Water profile:** ✅ approved as proposed.
- **Island base:** see mockups 30–31. **Recommended:** the main home stays on land, plus one island outpost on Mirror Lake. *Waiting for your confirmation.*
- **Vehicles:** ✅ the 5-vehicle roster is approved, and **ramming stays limited** for now.
- **Fishing:** ✅ my recommendation: one tension bar with per-fish behavior, plus quick-fish (§4.2).
- **Unique features:** ✅ both Rekindle the Grid and Horde Tides are kept.
- **Roadmap:** ✅ restructured into milestones and batches (§12, BUILD_PLAN.md).
- **Still open:** enable GitHub Pages before B01, and the lowest supported device (decide at G0).

**Asked in v4**
- **Water profile:** does the Pinewood Hollow layout fit your idea (a river splitting the map, a lake by home, a coast with the lighthouse isle, a marsh, a flooded town)?
- **Island base:** allow a small island **outpost** only (recommended), or let the main home be on an island?
- **Vehicles:** is the 5-vehicle roster right? Should **vehicle combat** (ramming) stay limited (Brutes stop you), or be more central?
- **Fishing minigame:** is a single tension bar plus a quick-fish option the right depth?
- **Unique features:** keep both **Rekindle the Grid** and **Horde Tides** for 1.0? If only one fits, I recommend Rekindle the Grid (cheaper, and it fits the title).

**New in v3**
- **Names:** "Scout" (dog), "Mack" (trader) and "Jess" (co-op partner) are placeholders. Keep them, or do you have names?
- **Survivors:** is a cap of 4 right, or should the compound stay smaller (2–3)?
- **Co-op:** should it stay post-launch (recommended), or move into 1.0 at the cost of about 4–5 more months?
- **Scope vs date:** if the 14–16 month estimate is too long, do you agree with the cut order (photo mode → journal → challenges → trader)?

**Carried over from v1** (recommendations unchanged)
6. Goal structure: relay masts + Final Night? 7. One home + light outposts? 8. Leaving home at night allowed? 9. Survival depth: food + water + one map rule? 10. Death: drop the backpack and recover it (v2 default)? 11. Launch maps: Pinewood Hollow + Harbor City? 12. Single-player at 1.0? 13. Platforms and business model? 14. Team size and the 14–16 month horizon?

Once these are answered, the next step is **Phase 0**: the art-direction brief, the in-engine visual target, and the three spikes. No production code will be written until the plan is approved.

---

## Appendix A: skill techniques adopted

Source: [gamedev-skills/awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills) (Apache-2.0). Only the skills relevant to a Three.js browser survival game were used.

| Skill | What we adopted | Where |
|---|---|---|
| `threejs-scene-setup` | `setAnimationLoop` + `Timer`, clamped dt, resize handling, render scale as a performance budget with adaptive steps and hysteresis, `WebGLRenderer` default, dispose discipline, render-on-demand for menus | §10.1, §10.3, §10.4 |
| `threejs-materials-lighting` | `MeshStandardMaterial` PBR, hemisphere + one shadowed directional key, fitted shadow frustum, bias tuning, avoid point-light shadows, PMREM `RoomEnvironment`, tone mapping + `OutputPass`, `alphaTest` for foliage | §10.3 |
| `threejs-gltf-loading` | GLB as the delivery format, meshopt / KTX2 decoders, `AnimationMixer` with cross-fades for near characters, `gltf-transform validate` | §10.1, §10.3 |
| `survival-crafting` | Graded needs (warn → slow damage), thirst faster than hunger, activity-linked drain, tech DAG, refining chains, atomic crafting, tool-tier gathering, regrowth, scarcity near base, incremental large-world saves | §4, §5, §8, §10.6 |
| `tower-defense` | Wave telegraphs, sawtooth pacing, early-wave bonus ("bell"), breaches cost twice, geometric HP growth, "can this lane hold?" math, maze-block placement check | §1, §3.1, §7 |
| `game-ai`, `ai-behavior-trees-utility-ai` | Decision separate from motion, BT + blackboard, utility targeting with response curves and hysteresis, staggered tick rates, flow fields for crowds, stuck timers | §7 |
| `level-design`, `procedural-gen` | Greybox before art, critical path + optional loops, teach → test, guide with light and landmarks, no soft-locks; seeded RNG, generate into data, validate before use | §2 |
| `game-feel`, `camera-systems`, `input-systems` | Three feedback tiers, trauma-based camera shake, hit-stop once per impact, accessibility toggles; frame-rate-independent camera smoothing with a deadzone and clamp; actions not keys, input buffering, rebinding | §6, §10.7 |
| `game-ui-ux`, `audio-design`, `save-systems` | Anchors, safe areas, screen stack, event-driven HUD; buses, LUFS targets, ducking, adaptive music; versioned atomic saves with a backup and migrations | §10.6, §11.4, §11.5 |
| `create-game-assets` | Art-direction brief, asset manifest, visual target approved before production, asset families, checks at gameplay scale, provenance, 3D gates (topology, pivots, collision proxies, LODs) | §11.1, §12 |
| `performance-optimization`, `prototype-fast` | Profile first, CPU vs GPU split, biggest cost first, budgets in CI, pooling; one-question time-boxed throwaway spikes with kill criteria | §10.4, §10.10, §12 |
