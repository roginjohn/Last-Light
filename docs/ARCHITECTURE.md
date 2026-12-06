# Architecture (living document)

> How the code fits together **today**. The target design is in [BUILD_PLAN.md §3–§5](BUILD_PLAN.md). This file is updated whenever the structure changes.

## Current state (after B24)
```
src/
├─ main.ts               entry: build label, capability check, tier choice, starts Game, loads debug overlay on demand
├─ features/            one feature module per file (player, zombies, combatFx, clock, night, inventory, scavenge, stealth, survival, build, power, scout, radio, garage, driving, water, fishing, farming, crafting, progression, audio; outposts, campaign, survivors, trader, hazards, roster, grid, tides, sites, shipyard, levels, arsenal, ziplines, journal, tutorial with their …Live.ts chunks); index.ts = FEATURES; tutorial.ts (B59, ADR 0064): the Pinewood coach card, gated at boot by withTutorialGate (off on other maps and `?seed=` pages), its pure steps in tutorialSteps.ts and a `tutorial` save slice plus the account flag `last-light:tutorial`; audioRoutes.ts (lazy) bridges game events to the audio layer, and captions.ts turns them into subtitles (ADR 0061);
│                        views/ (craftingView, buildView, progressView: lazy view builders; shared.ts: leaf helpers only, ADR 0023)
├─ app/
│  ├─ game.ts            composes sim + renderer + input + screens + features; runs the loop; layout watcher,
│  │                     dynamic resolution, battery saver; the world: colliders of every tile at boot, models streamed (B22)
│  ├─ mapChoice.ts       chooseMap (remembered choice, `?map=` overrides), slotOf (a save slot per map; Pinewood keeps slot-1),
│  │                     mapIndex/noteMap (each map's last saved day for the menus) (ADR 0057)
│  ├─ saves.ts           GameSaves: load on boot, autosave at quiet moments, Save now / export / import / new game (B21, lazy)
│  ├─ framePacer.ts      FramePacer: the battery saver's 30 fps cap, and 10 fps while a menu pauses the world (ADR 0060), without slowing the game
│  ├─ controls.ts        GameControls: keyboard, mouse, touch and gamepad → one FrameInput per frame; camera turn and snap;
│  │                     aim from the cursor, an Attack drag or aim assist (ADR 0015); loads the gamepad reader on the first
│  │                     pad and polls it before the frame pacer; pad build mode moves the ghost with the stick (ADR 0061)
│  ├─ rebinding.ts       syncBindings: the player's key and pad overrides into InputState, and the HUD's prompt labels
│  │                     for the device in use (ADR 0061)
│  ├─ aim.ts             aimAssist(): nearest living target in a 140° cone (read-only over the combat grid)
│  ├─ simDriver.ts       fixed-step driver with hit-stop (sim freezes, input keeps queueing)
│  ├─ featureModule.ts   FeatureModule interface (install, optional onInput)
│  ├─ gameUi.ts          GameUi: HUD/settings stores, menus as screens, night pause, live camera settings
│  ├─ photoGate.ts       PhotoGate (ADR 0059; startup): P or the pause menu's button opens photo mode as a screen (paused
│  │                     like the pause menu), loads photo/ on first use, closes it with P, Esc or ✕
│  ├─ photo/             photoMode.ts (lazy): the free or orbit camera, its own post pipeline (tilt-shift, grade, MSAA),
│  │                     the time-of-day hold, Rook's poses, hidden characters, the frame overlay, PNG capture;
│  │                     photoMath.ts (ranges, roam clamp, file name, poses; unit-tested)
│  └─ screens.ts         ScreenStack (game, settings, warning, photo…); screens can pause the sim; remove() from anywhere
├─ core/                 (depends on nothing else in src)
│  ├─ fixedStep.ts       FixedStepClock: 20 Hz ticks + render alpha, capped catch-up
│  ├─ rng.ts             seeded Rng (sfc32) with fork()
│  ├─ events.ts          typed EventBus + GameEventMap (augmented by features)
│  ├─ commands.ts        CommandQueue + GameCommandMap (augmented by features)
│  ├─ flags.ts           FeatureFlags with URL overrides
│  ├─ math.ts            lerp, lerpAngle, damp
│  ├─ settings.ts        player settings (blood, HUD theme/opacity, camera, graphics, night pause, parental PIN):
│  │                     validated per field, localStorage + URL overrides
│  ├─ noise.ts           hash2, valueNoise2, fbm2 (deterministic, for terrain and builders)
│  ├─ difficulty.ts      difficulty presets (B57, ADR 0062): Easy, Normal, Hard as horde and loot knobs (here so the UI can use them)
│  ├─ siteLayout.ts      a signature site's floor plan (B48): planOf, planIssues, roomAt, wallRuns, plan ↔ world
│  ├─ time.ts            clampDelta
│  └─ buildInfo.ts       build label
├─ content/              DATA ONLY: JSON + valibot schemas (imports nothing but core and valibot)
│  ├─ items/ weapons/ zombies/ loot/ spawns/ bases/ nights/ lootables/ sites/ structures/ recipes/ tech/ skills/ maps/ balance/   *.json data files
│  │                     (balance/director.json: the night director, B19; maps/pinewood.json + balance/world.json: the map, B22)
│  ├─ schemas/           one schema per collection + one per balance section (scavenge.ts: lootables, sites, tools; build.ts: structures;
│  │                     crafting.ts: recipes, tech)
│  ├─ validate.ts        parseContent(): schemas, unique ids, cross-references → plain data + issues; buildContent() adds the registries (tests, tools)
│  ├─ validateCrafting.ts  crafting references and techCycle(): the tech tree must be acyclic (B18)
│  ├─ validateWorld.ts   map checks without models: complete grid, kits, prop anchors in their tile, roads on the map (B22)
│  ├─ validateDecks.ts   decks and ziplines: unique ids, on the map, stairs that fit, no steeper than 45°, no overlaps; a line
│  │                     starts on a deck, drops ≥ 2 m, 8–120 m long (ADR 0057)
│  ├─ validateJournal.ts  the journal: kits and clues on their map, stashes reachable, decor named by its set, rewards are
│  │                     cosmetics, paint cosmetics are vehicle paints, pools bigger than the picks (ADR 0058)
│  ├─ validateOverlay.ts  each map's overlay merged over the base balance and checked as a whole (its map, night, site; only
│  │                     optional sections turned off) (ADR 0057)
│  ├─ registry.ts        Registry<T>: get(id) / has / all (sorted)
│  ├─ assemble.ts        Content type + assembleContent(): registries from validated data (all that runs at startup)
│  ├─ slots.ts           EQUIP_SLOTS (its own module, so the game doesn't load the schemas)
│  ├─ virtual.d.ts       types for `virtual:content`, `virtual:content-text` and the lazy chunks
│  ├─ text.ts            textOf(kind, id): item, structure and tech descriptions, served apart for the menus (ADR 0028, B27)
│  └─ index.ts           CONTENT: `virtual:content` (validated when bundled, tools/build/contentPlugin.ts; ADR 0028) → registries;
│                        loadMaps() adds the maps and the late balance sections (`virtual:content-late`, ADR 0048) at boot;
│                        overlays/<map>.json: a map's rule module; overlaid(content, id) (pure) and applyMap(id) at boot (ADR 0057);
│                        loadJournal() adds the journal (`virtual:content-journal`, its own chunk) with each map's sets (ADR 0058)
├─ platform/
│  ├─ capabilities.ts    WebGL 2 + IndexedDB check
│  ├─ device.ts          device hints (cores, memory, mobile, GPU string); size classes, safe areas, watchLayout (M1)
│  ├─ input.ts           InputState: actions, bindings, held/pressed edges, move axis, zoom steps, virtual (touch)
│  │                     actions, analog axis, gesture turn/pinch, input mode; keyboard + wheel + right-drag wiring
│  │                     (events from inside UI dialogs are left to the UI)
│  ├─ bindings.ts        rebinding (ADR 0061): mergeBindings, rebind (keys and pad apart; a code moves from its old action),
│  │                     labels for keys and pad buttons, keyLabels (prompt keys for the device in use)
│  ├─ gamepad.ts         the pad reader (ADR 0061, lazy): Pad<n> codes through the bindings, sticks (move, turn, zoom), menu
│  │                     navigation (focus, steps, tabs, back), build-mode piece picks, presses for the Controls page
│  ├─ touch/             TouchControls (finger roles: button, floating stick, camera), stick.ts, gestures.ts (ADR 0015)
│  └─ offline/           the offline-ready app (ADR 0060): swCore.ts (install, activate, routing, cache-first files and
│                        network-first pages; pure, unit-tested), sw.ts (the worker entry, built to dist/sw.js by
│                        tools/build/swPlugin.ts with the build's file list; B60: `about/` is neither precached nor routed,
│                        so the landing page always comes from the network), register.ts (registers after startup; ?nosw removes;
│                        watchForUpdate, B58: an hourly check, and "a new version is ready" when a new worker takes over)
├─ assets/               procedural models (imports three + core only; import from assets/index.ts)
│  ├─ kit.ts             BuildKit: seeded Rng + material cache ("world" flat + grain, "char" smooth), box/rbox/at helpers
│  ├─ palette.ts         mockup-16 colors
│  ├─ builders/          ground (terrain, road, slab, grass), vegetation, props, buildings, characters (11 joints, hero/crowd LOD)
│  ├─ builders/items.ts  held items built with their grip offset (crowbar); attachItem(rig, socket, item)
│  ├─ builders/structures.ts  barricade, barricade rubble, backpack (B10); workbench, sawhorse, kitchen (B18)
│  ├─ builders/dog.ts    Scout's segmented rig (B24); clips/dog.ts his clips as data
│  ├─ builders/power.ts  generator, solar panel, battery bank, floodlight, spike strip, barbed wire, tripwire (B23)
│  ├─ builders/coast.ts  reeds, lighthouse, wreck, shipping container (B33)
│  ├─ builders/vehicles.ts  pickup and bicycle drawn part by part (B34; the Garage lift itself is in structures.ts)
│  ├─ builders/bigVehicles.ts  van, armored truck and trawler part by part; boat upgrades (sail, plating, hook); decals (B49)
│  ├─ builders/arsenal.ts  the forge, the six ranged weapons and the throwables in the air (B50)
│  ├─ builders/levels.ts  the safehouse by base level (cabin → porch → shutters → cladding and solar → second floor and
│  │                     radio mast), the bunkhouse, watchtower, med station and decor (B51; lazy)
│  ├─ builders/yard.ts   the shipyard's slipway (ramp, rails, cradle, gantry crane) and boat shed, with colliders (B49)
│  ├─ builders/sites.ts  a signature site's building from its plan: walls, lintels, windows, cut-away roof, wall colliders (B48);
│  │                     siteFurniture.ts its furniture and door leaves (lazy, with the sites chunk)
│  ├─ builders/places.ts gas canopy, road sign, clinic, barn, hay bale, tent, picnic table, fire pit, relay mast, transformer, water tower (B31)
│  └─ clips/             clips as data: clip.ts (format: loop/hold/mask, validator, sampler), rook.ts, zombie.ts
├─ world/                the open world (ADR 0025; pure: no three, no render): map.ts (WorldMap: tile grid, rings, the height
│                        function, per-tile heightmaps, heightAt, road pieces), assemble.ts (hand props + seeded Poisson
│                        scatter per kit; kit template props, B31), index.ts (World: assembled tiles; clearings; worldSites +
│                        siteSlots for tile deltas; dangerAt, B31),
│                        validate.ts (overhang, road lanes, home, crossings, reach; run on built footprints in tests),
│                        water.ts (Water: lakes and rivers carved into the height function; depthAt, bodyAt; piers, pierAt; ADR 0031–0032;
│                        regions (sea, marsh, flood) with islands, B33),
│                        decks.ts (Decks: raised plateaus with edge walls and stairs; deckAt, at, walls, near; map.standAt and
│                        propAt lift bodies and props onto them; ADR 0057)
├─ save/                 saves (ADR 0024): format.ts (envelope, SAVE_VERSION = 2), migrations.ts (1→2: scavenge tile deltas), codec.ts (gzip JSON),
│                        storage.ts (IndexedDB slot + backup, atomic; memory), index.ts (capture, check, restore, SaveStore),
│                        account.ts (account-wide carry-over: perks, blueprints, cosmetics; a union that never shrinks; ADR 0057),
│                        challenges.ts (the day's and week's challenges, their progress and claims, `last-light:challenges`),
│                        look.ts (what Rook and Scout wear, `last-light:look`; owned cosmetics) (ADR 0058)
│                        A real save from every shipped build is in tests/fixtures/saves/builds/ (B58, ADR 0063): every one must
│                        still load (tests/scenarios/saveFixtures.test.ts, tests/e2e/saveFixtures.spec.ts); add the new build's
│                        with tools/saves/capture-fixtures.mjs after each release
├─ sim/                  (never imports three/ui/audio/render)
│  ├─ persist.ts         save parts: each module registers its slice (key, schema, save, load); a slice for a part that
│  │                     registers later (a chunk after startup, B37) waits for it and is kept in saves meanwhile
│  ├─ simulation.ts      Simulation: bitECS world, per-sim component stores, ordered systems, step()
│  ├─ simulation.ts      also: despawn(), collision world, and the core movement system (bodies slide) at MOVEMENT_ORDER
│  ├─ components.ts      core stores: Transform (+prev for interpolation), Velocity, Body (radius), Visual
│  ├─ collision/         CollisionWorld (static boxes + tagged wall boxes, ADR 0007/0011); AgentGrid (moving bodies, rebuilt per tick)
│  ├─ combat/            getCombat(sim): Health/Defense/Knockback/Stagger/Dead, strike() arc sweeps, damage pipeline (ADR 0009)
│  ├─ player/            Rook controller: walk/sprint/crouch/dodge, stamina, i-frames, input buffering, down/get up at home;
│  │                     attack.ts (swings, durability); playerOf(sim)
│  ├─ ai/                zombie AI (ADR 0010): bt.ts (behavior trees), senses.ts (sight, the shared noise board getNoise, Perception for light and darkness, utility),
│  │                     nav.ts (NavGrid, FlowField, getNav: breakable wall cells), blackboard.ts, brain.ts (trees, steering,
│  │                     attacks, breaching, hunters, LOD), gates.ts (which gate a Brute goes for, B23); senses.ts also
│  │                     combines ground fields (floodlights, barbed wire) with the stealth perception
│  ├─ inventory/         containers.ts (atomic slot operations), index.ts (backpack, stash, equipment, quickbar,
│  │                     inventory/op commands, weapon wear, death bag; ADR 0014; a side container (a vehicle's cargo, B36)
│  │                     stands in for the stash), save.ts (the save part)
│  ├─ survival/          registerSurvival: food and water, graded consequences, regen, item use, infection (ADR 0019)
│  ├─ stealth/           registerStealth: footsteps, darkness and the flashlight (Perception), batteries, silent
│  │                     takedowns (ADR 0018)
│  ├─ scavenge/          registerScavenge: containers and gather nodes, hold-to-interact, tools, noise, restock (ADR 0017);
│  │                     loot.ts (rollLoot: weighted drop tables, scarcity near home)
│  ├─ time/              registerClock/getClock: the day/night clock (phases, hours, days, dusk slow-down hook; ADR 0013)
│  ├─ base/              index.ts: walls and gates as structures with HP (growable, stable ids), breach, repair, gates
│  │                     Rook walks through, defense rating, weakest wall, getBase (ADR 0011, 0020);
│  │                     build.ts: building commands, placement checks, maze safety, upgrade, demolish and refund;
│  │                     damage() (breaches wreck stations); stations are structures too (B18), outside the defenses
│  ├─ director/          the night director (ADR 0022): plan.ts (planNight: sawtooth budget, roster, Big Nights, waves,
│  │                     spawn points by direction; pure, so the dusk forecast is what spawns); index.ts (registerNight,
│  │                     getNight: plans at dusk, runs waves and gaps, the bell, breach costs, the dawn tally; B38: a wave
│  │                     while Rook is away is simulated by sim/siege, and sleeping away simulates the rest of the night)
│  ├─ progression/       registerProgression: XP, levels, skill points, perks, blueprints on pickup, zombie drops, the dawn
│  │                     report; modifiers.ts: stat modifiers per simulation, (base + Σadd) × Πmul (ADR 0023)
│  ├─ power/             registerPower (ADR 0026): networks by cable range, the load budget (solar → generators → batteries),
│  │                     fuel and refuelling, lit floodlights as a ground field, rating; saves fuel and charge
│  ├─ scout/             registerScout (ADR 0027): Scout the dog: found on day 2, commands, nose, bond, hunger, hurt/limp
│  ├─ water/             registerWater (ADR 0031): WaterRules on the sim (depth, bands, body, pier); bodies on the ground; waterBand, crossesDeep
│  ├─ farming/           registerFarming (ADR 0033, 0047): plots (beds, fields, the greenhouse), plant/water/fertilize/harvest/fill on E,
│  │                     rain, trampling, soil, save part; grow.ts (pure growth, water, harvest with soil); outdoors.ts (storms
│  │                     flatten tall crops, crows and the scarecrow/Scout, sprinklers on power)
│  ├─ power/handle.ts    powerOf(sim): whether a piece is powered (B42: the sprinkler)
│  ├─ fishing/           registerFishing (ADR 0032, 0048): cast/wait/bite/fight, rods and lures, casting from a boat's seat
│  │                     (seat.ts: the driving module asks), lore from bottles, the fish log save part; line.ts (pure: tension
│  │                     bar, canBite availability rules, rollBite, gearCatch); gear.ts (traps set from the inventory and filled
│  │                     at dawn, the cast net, the spear in the shallows)
│  ├─ hazards/           registerHazards (ADR 0049): lightning and the rod, fire (fire.ts: bounded spread, douse with E),
│  │                     warmth (warmth.ts, pure), toxic zones and the gas mask's filter, the rain tank; save part
│  ├─ roster/            registerRoster (ADR 0050): crawler.ts (hide, grab; light, Scout's nose and hits reveal), screamer.ts
│  │                     (draw breath, shriek: alert within 100 m, cut off by a kill or stagger), bloater.ts (toxic cloud on
│  │                     death; the gas mask), hordes.ts (roaming hordes: dots that drift to noise, bodies near Rook, spotted
│  │                     on the map, reform), the field guide; hook.ts (rosterOf: the map's spotted hordes); save part
│  ├─ grid/              registerGrid (ADR 0051): substations, lines and zones (graph.ts: poweredNodes, pure), repairs on E,
│  │                     streetlights as a perception ground field (lamps.ts), services (pump, freezer, charger), charging,
│  │                     electric fences, outages at dawn; hook.ts (gridOf: base power feed, roamer draw, the radio's
│  │                     outage, the map); save part
│  ├─ tides/             registerTides (ADR 0052): horde tides on a tile graph (graph.ts: dry edges, bridges, Dijkstra, pure),
│  │                     tide.ts (form, steer by lure > glow > home > wander, advance, camp), work.ts (lures from the pack,
│  │                     car alarms, the bridge charge and fuse, rebuilding, the lookout), bodies.ts (zombies near Rook),
│  │                     save.ts; hook.ts (tidesOf: the radio's forecast, roamers' sweep, the map)
│  ├─ sites/             registerSites (ADR 0053): signature sites from their map props (layout.ts: placement, door boxes),
│  │                     locked/barred doors as tagged colliders, hold E (search, switch, goal, cot, key, bar), residents
│  │                     that wake near Rook, hints, the riot vest's armor, the plant's dawn water; save.ts
│  ├─ shipyard/          registerShipyard (ADR 0054; after startup): the trawler hulk's three paid stages (hold E, done at
│  │                     the next dawn: a due day, saved), the launch into the garage, the hulk's collider
│  ├─ journal/           registerJournal (ADR 0058; after startup): entries found by searching their kit's containers, sets
│  │                     (XP and decor), stash clues dug with a held E, the logbook and survivor stories, track counts
│  │                     (`journal/track`); hook.ts (a set complete? stash pins) for build and the map; challenges.ts
│  │                     (dayKey, weekKey, pickChallenges: date-seeded, offline)
│  ├─ ziplines/          registerZiplines (ADR 0057; after startup): hold E at a line's top, ride at 11 m/s under the cable
│  │                     (no harm; E is the ride's), let go at the foot
│  ├─ levels/            registerLevels (ADR 0056; after startup): base levels 1–5 raised at the safehouse door (hold E by
│  │                     day: needs, then a cost), the safehouse's collider, watchtower warnings at night, the med
│  │                     station's healing; it sets base/levelHook.ts (radius, wall cap, piece limits, beds, the roof
│  │                     mast's channel, decor morale, mending, the guard's reach) for build, survivors and the radio
│  ├─ arsenal/           registerArsenal (ADR 0055; after startup): hand.ts (the raised ranged weapon: draw, aim assist,
│  │                     shots, projectiles swept against walls and bodies, pierce, recovered ammo, gun noise), throws.ts
│  │                     (lure, cracker, fire and blast throwables), mods.ts (fit, wear, effective stats), hook.ts (HUD)
│  ├─ radio/             registerRadio (ADR 0030, 0049): weather each day (noise scale, wet; 5-day forecast); a bench hears 2–3 seeded messages (roll.ts, pure); supply crate; horde warning → director
│  │                     (never dies), saves; brain.ts (his behaviour tree), steer.ts (gates and corners), types.ts
│  ├─ traps/             registerTraps: spike strips, barbed wire (a slow field), tripwire alarms; uses, rearming; saves uses
│  ├─ crafting/          registerCrafting: recipes by hand (held) and at stations (queued at home, run while away),
│  │                     atomic crafts, learning tech; tech.ts: the tech known per simulation (ADR 0021)
│  ├─ explore/           fog of war and the waypoint (B32): seen tiles, map/waypoint, saved
│  ├─ garage/            registerGarage (ADR 0039): vehicles at home, part slots, the lift's install/remove job (sim time, at home),
│  │                     a crafted vehicle from its frame, saves; stats.ts (pure: vehicleStats, missingSlots, fitRefusal);
│  │                     donors.ts (donor chassis in the world: strip with a wrench, hauled onto the lift, solid until then)
│  │                     save.ts (the save part: positions, fuel and hitches too, B35; cargo and moorings, B36); types.ts;
│  │                     a vehicle's station (the Garage, or the Dock for boats, B36) is where its lift work happens;
│  │                     api.ts (the Garage interface) and handle.ts (getGarage): B37 loads the garage after startup;
│  │                     looks (paint, decal) and names, armor and salvage capped at 0.9 (B49)
│  ├─ run/               the run (B39, ADR 0044): Campaign, Endless or Custom (day, horde, loot, masts, permadeath), saved;
│  │                     runOf(sim) for the clock, the director and scavenging
│  ├─ campaign/          registerCampaign (ADR 0044; after startup): relay masts (repair, signal, channels), the rescue call,
│  │                     the Final Night, the rescue at home, permadeath; hook.ts (the director and the radio read it)
│  ├─ survivors/         registerSurvivors (ADR 0045; after startup): distress-call recruits, bunks, needs and mood, injuries,
│  │                     saves; jobs.ts (where each role works, sleeps or keeps watch); dawn.ts (eating from the stash, each
│  │                     role's dawn work, the guard's shots at night, the cook's modifiers)
│  ├─ trader/            registerTrader (ADR 0046; after startup): Mack's seeded visits (an outpost, or home), each visit's
│  │                     barter offers, trades, trust 1–5, saves; hook.ts (the radio announces him)
│  ├─ siege/             the siege simulation (ADR 0043): simulate.ts (pure: a wave against the walls, calibrated against real
│  │                     nights), index.ts (home's walls, landing the blows, hunters near Rook), hook.ts (the director finds it;
│  │                     it loads after startup)
│  ├─ tuning/            the balance harness (B57, ADR 0062; pure, not in the game's bundles except through the dev panel):
│  │                     economy.ts (yields, daily income, days of income), hold.ts (a night against walls with Rook
│  │                     defending, over simulateWave), campaign.ts (whole campaigns for a Profile), harness.ts (100 seeds →
│  │                     a Report), bands.ts (targets per difficulty), tonight.ts (canHold on the running game's walls)
│  ├─ outposts/          registerOutposts (ADR 0043; loaded after startup): claimable camps (bed and sleep, stash, a wall budget),
│  │                     fast travel by day, saves; handle.ts (getOutposts: build mode and the map look outposts up);
│  │                     mobile outposts (B49): a whole vehicle flagged `outpost` is a destination, boarded at its wheel
│  ├─ vehicles/          registerDriving (ADR 0040; loaded after startup): handling.ts (pure: point-to-go controls, the bicycle
│  │                     model with grip, fuel math), motion.ts (the driven vehicle's tick: ground, collisions, fuel, wear, the
│  │                     trailer, noise and horn), contact.ts (ramming by mass, zombie blows, night wear), world.ts (cars for
│  │                     owned vehicles: parking colliders, nearest, hitching, launch spots), index.ts (getting in and out,
│  │                     refuelling, headlights); boats (ADR 0041): buoyancy.ts (pure: the hull's damped heave and roll, swell,
│  │                     afloat, drift, moorings, rowing on stamina), boats.ts (boats on the water: height, aground, drift, landing,
│  │                     mooring, hauling; who may go on the sea, B37), cargo.ts (each vehicle's cargo container, the inventory's side pane), ready.ts (debug);
│  │                     aboard.ts (B49: the bunk's sleep and the net winch), the sail (motion.ts: windShare), boarding
│  └─ zombies/           getZombies(sim): stores, AI and spawn(); registerZombies places content spawn groups; roamers.ts: day roamers by danger ring (B31) and the Drowned in the shallows (B33)
├─ audio/                sound (ADR 0034; plain Web Audio, never imports sim/render/ui): engine.ts (groups, limiter, effects with voice limits,
│                        crossfaded loops, first-tap unlock), catalog.ts + files.json (sounds; built by tools/audio/build.py), mix.ts and
│                        director.ts (pure: placement, voices, threat and music layers)
├─ render/               dither.ts (B30: see-through around Rook, a patch on the world's materials)
│  ├─ comfort.ts         render-side accessibility (ADR 0061): the flash scale (Reduce flashing) and the good/bad colours
│  │                     (colour-blind palettes) that effects read each frame
│  ├─ renderer.ts        WebGLRenderer per quality preset
│  ├─ quality.ts         Mobile/Low/Medium/High presets + chooseTier()
│  ├─ resolution.ts      ResolutionGovernor: scales the pixel ratio from the time between frames (phones; probes up with back-off,
│  │                     learns a pace cap such as Low Power Mode's 30 fps; ADR 0029)
│  ├─ worldView.ts       scene + lighting + camera rig + optional post pipeline; render() and resize(); `override` (photo mode)
│  ├─ cameraRig.ts       perspective/ortho camera: deadzone, look-ahead, zoom, bounds, trauma shake, yaw turn + 45° snap
│  ├─ cameraMath.ts      pure camera helpers + screen→world move mapping (unit-tested)
│  ├─ lighting.ts        LIGHT_PRESETS (day/golden/dusk/night/overcast), fitted + texel-snapped sun shadows;
│  │                     lightAtHour/blendLight: presets blended through the day (B12); `hold` pins the hour (photo mode)
│  ├─ post.ts            GTAO + output pass (High only, lazy chunk); options: no AO, passes after the output, MSAA samples
│  ├─ photo/             looks.ts (the photo looks as grades), passes.ts (tilt-shift and grade shaders), frame.ts (the
│  │                     frame and logo, the same on screen and in the PNG) (ADR 0059)
│  ├─ staticBatch.ts     bakeStatic(): material color → vertex colors, merge by surface key (ADR 0004); `coarse` snaps surfaces (tiles)
│  ├─ skinnedRig.ts      skinRig(): a jointed model (Rook, Scout) as one skinned mesh per kind of surface; joints stay posable (ADR 0029)
│  ├─ dispose.ts         disposeObject
│  ├─ scenes/street.ts   the mockup-16 street (look-dev; the play scene is now the map's `street` tile)
│  ├─ world/             the world as drawn (ADR 0025): kitProps.ts (prop kind → builder), tileBuilder.ts (buildTile: terrain
│  │                     patch, roads, props, grass, coarse batch; tileColliders/worldColliders/boundaryWalls), tile.worker.ts,
│  │                     propColliders.ts (B31: each distinct prop built once for its footprint, then moved into place),
│  │                     packTile.ts (transferable arrays ↔ meshes), tileSource.ts (WorkerTileSource, main-thread fallback),
│  │                     streaming.ts (TileStreamer: load ring 1, unload at 2, dispose), backdrop.ts, index.ts (WorldModels),
│  │                     decks.ts (blocks with facade bands, top slabs, parapets, stairs; a floor deck's loft cuts away; ADR 0057),
│  │                     water.ts (lazy: lit water per body from a baked depth texture, foam, waves, fish shadows; piers; B26–B27)
│  ├─ bridge.ts          RenderBridge: entity → pooled object or instance slot, interpolated transforms
│  ├─ visualPool.ts      VisualPool: per-kind factories, acquire/release/prewarm, stats
│  ├─ anim/              animation (ADR 0008): pose.ts (offset poses → joint matrices), animator.ts (locomotion,
│  │                     actions, crossfades, procedural lean/breathing/look-at); dogPose.ts (Scout's clip player, B24)
│  ├─ crowd/             instanced animated crowds (ADR 0006): bake.ts (clips → texture, joint-space geometry),
│  │                     material.ts (skinning shader patch + depth), batch.ts (CrowdBatch: instancing, culling,
│  │                     hero rows), heroes.ts (HeroCrowd: CPU-posed nearest zombies, phase hand-over); createZombieCrowd takes a rig builder (B45)
│  ├─ colliders.ts       extractColliders(): builder footprints → world boxes for the sim
│  ├─ vfx/               pooled effects: particles.ts, decals.ts (shader fade), damageNumbers.ts (DOM pool)
│  └─ features/          player.ts (Rook + crowbar, Animator), zombies.ts (hero crowds per archetype; addLateZombieCrowds
│                        registers archetypes after startup, B45), combatFx.ts (gore tiers),
│                        base.ts (instanced barricades and rubble, splinters, gates, station models), bags.ts (dropped bags),
│                        scavenge.ts (gather nodes: one baked batch, rebuilt when a node is spent or grows back),
│                        stealth.ts (flashlight spot light and beam, noise ring, ? and ! markers as instanced billboards),
│                        build.ts (the ghost, the build grid, target and weakest-wall outlines),
│                        power.ts (cables, the floodlight spot pool and ground glows, spent-trap rings, B23; lazy chunk),
│                        scout.ts (Scout's visual and clips player, nose markers, "WOOF!", B24; lazy chunk)
│                        grid.ts (far lights, ground pools, nearest point lights, substation hum, sparks, snapped
│                        poles, service models; B46; lazy chunk)
│                        tides.ts (dust over far tides, lure models and their lights, the charge, the blast, broken
│                        deck stubs; B47; lazy chunk)
│                        sites.ts (signature sites' furniture, locked doors, the shutter and the bar; B48; lazy chunk)
│                        shipyard.ts (the hulk by stage, the work lamp; B49; lazy chunk)
│                        levels.ts (the safehouse rebuilt per level, the mast's blinking light; the new pieces' models;
│                        B51; lazy chunk)
│                        looks.ts (cosmetics on Rook's and Scout's rigs: badge, bandana, cap; B53; lazy chunk)
│                        arsenal.ts (shot streaks, tracers, muzzle flash, throw arcs, flames, sparks, blasts; the forge
│                        and the ranged weapons in Rook's hand; B50; lazy chunk)
│                        garage.ts (donors in the world, B34; lazy chunk), vehicles.ts (vehicles through the render bridge, part by
│                        part, tilted to the ground, boats rolled by their hull; the headlight spot; B35–B36; lazy chunk)
│                        fishing.ts draws trap floats and registers the cleaning table's model (B43);
│                        hazards.ts (flames, toxic haze, the lightning bolt and flash, the lightning rod's model; B44; lazy chunk)
│                        roster.ts (the Crawler, Screamer, Bloater and armored crowds from assets/builders/roster.ts, shriek
│                        rings, cloud domes; B45; lazy chunk)
│                        farming.ts also registers the farm's piece models with base.ts (addPieceModels, B42)
│                        trader.ts (Mack and his cart where he trades today; B41; lazy chunk)
│                        survivors.ts (a figure each, walking or lying in a bunk, with a DOM label over the head; B40; lazy chunk)
├─ ui/                  Preact + signals (ADR 0012; never imports sim/render/three)
│  ├─ lazy.tsx           lazyComponent(): menus load on demand and are preloaded after startup (B16)
│  ├─ mount.tsx          mountUi(): HUD + menus over the game, theme from settings; data-size/data-input/data-menu, --safe-*
│  ├─ store.ts           HudStore (vitals, weapon, night, feed, prompt, menu) and SettingsStore (save, parental lock)
│  ├─ theme.css          theme tokens (Dark/Light, --ll-alpha) and component styles
│  ├─ controls.tsx       Choice (radio group), Switch, Slider (44 pt hit areas), useFocusTrap
│  ├─ hud/               Hud.tsx (vitals, clock card, feed, weapon + quickbar, actions, prompt, tracked item, wave card), clockText.ts,
│  │                     waveTypes.ts; TopButtons.tsx (build, light, map, bag, pause); Coach.tsx + coach.css (lazy, B59: the tutorial card);
│  │                     tip.ts (B59: `data-tip` tooltips with the bound key, drawn by CSS on hover with a mouse or pad and on focus; none on touch)
│  ├─ menus/             PauseMenu.tsx (rail + sheet, ADR 0016) with QuickSettings.tsx, TouchSettings.tsx, Help.tsx (B59: Play the tutorial again; B60: Credits at the end, strings in strings/enCredits.ts), Character.tsx, SavePage.tsx
│  │                     (+ the Add to Home Screen tip), pause.css; ParentalLock.tsx, ContentWarning.tsx, RotateCard.tsx
│  ├─ touch/             TouchOverlay.tsx: the floating stick and the action arc (drawings + data-touch-action hit areas)
│  ├─ build/             BuildMode.tsx (mockups 07 and 40: keys, defense, piece or wall card, carousel), types.ts, build.css
│  ├─ radio/             RadioPanel.tsx (the Radio tab, mockup 19), types.ts, radio.css (B25)
│  ├─ trader/            TraderPanel.tsx (the Trader tab, mockup 19; lazy; only at the cart), types.ts, trader.css (B41)
│  ├─ journal/           JournalPanel.tsx (the Journal tab, mockup 22: sets, logbook, stories, the challenges with Daily,
│  │                     Weekly and Rewards; lazy), types.ts, journal.css (B53)
│  ├─ photo/             PhotoPanel.tsx (photo mode, mockup 21: top bar, Camera and Look panel, grid, shutter; lazy),
│  │                     types.ts, photo.css (B54)
│  ├─ survivors/         SurvivorsPanel.tsx (the Survivors tab, mockup 18; lazy), types.ts, survivors.css (B40)
│  ├─ progress/          SkillsPanel.tsx (the Skills tab, LevelBox), DawnReport.tsx (lazy; mockup 11), types.ts, progress.css
│  ├─ crafting/          CraftingPanel.tsx (the inventory's Crafting tab, mockups 08 and 39: chips, recipes, hold to craft,
│  │                     queues, tech, Track), types.ts, crafting.css
│  ├─ inventory/         InventoryScreen.tsx (desktop mockup 08 / phone mockup 38 layouts, Backpack and Crafting tabs, keyboard), Slot.tsx,
│  │                     Details.tsx (details + phone action panel), useSlotDrag.ts (mouse drag, long-press drag),
│  │                     ItemIcon.tsx, types.ts, phone.css
│  ├─ map/               the map (B32): draw.ts (flat map drawing, projection, pins, bearings; addMapOverlay, B46–B47), gridOverlay.ts (the night map, lazy), tidesOverlay.ts (tides and their paths, lazy), MapPanel.tsx (the Map tab),
│  │                     Minimap.tsx (the HUD's minimap), types.ts, map.css
│  └─ strings/           every UI string: en.ts (+ enLoop.ts, B18 on); enMenus.ts holds the menus' strings, which load with the menus (ADR 0028)
└─ dev/
   ├─ debugOverlay.ts    fps, frame/sim ms, draws, triangles, entities, tier, camera, light, AO (?debug=1, F3, F4 shake)
   ├─ lookdev.ts         static scenes for the visual goldens (?lookdev=1, ?lookdev=crowd)
   ├─ benchmark.ts       device benchmark on the 300-zombie scene (?bench=1)
   ├─ animViewer.ts      every clip with blends, Rook + walker (?animdev=1)
   ├─ mapEditor.ts       the dev map editor (?editor=1, B31): paint kits, place kit props, export; mapDraft.ts is its model
   ├─ tunePanel.ts       the tuning panel (?tune=1, B57): knobs, can tonight's walls hold, 100 campaigns against a preset's bands
   ├─ saveCheck.ts       B58: checks any save against the running game as loading would (migrate, envelope, every slice) (__lastLight.saveCheck)
   └─ drawBreakdown.ts   B58: the next frame's draw calls counted by named object, shadow passes too (__lastLight.drawBreakdown)
```

## How a frame runs
1. `Timer` measures the frame. `clampDelta` guards against stalls and hidden tabs.
2. If the top screen doesn't pause the sim: input → `FrameInput` (world-space move) → each feature's `onInput` pushes **commands**.
3. `FixedStepClock.advance(dt)` → run 0..5 `sim.step()` (20 Hz). Each step saves the previous transforms, drains commands, and runs the systems in order.
4. `RenderBridge.sync(alpha)` interpolates visuals between the previous and current tick.
5. A pending canvas size change is applied first, before anything draws (ADR 0066). The camera rig follows the focus entity (deadzone + velocity look-ahead), lighting refits the shadow box to the view (snapped to whole texels in the light's own axes, B61), then render (through GTAO on High). `renderer.info` is reset once per frame so the stats count every pass. Input edges are cleared. Stats are updated.

## How to add content
1. Add or edit a JSON file in the right `src/content/<folder>/` (any file name; each file is an array of entries). Balance values go in `balance/<section>.json`.
2. Run `npm run content`. It lists every schema or reference problem with file and field.
3. A new *kind* of content (a new folder or balance section) also needs a schema in `content/schemas` and an entry in `validate.ts` (and, for a new folder, in `content/assemble.ts`).
4. The game gets the content already validated: `tools/build/contentPlugin.ts` validates it when bundling (the build, the dev server and the tests all fail on a bad file) and serves it as `virtual:content` with the defaults filled in. The schemas never load in the browser (ADR 0028).

## How to add a feature
1. `src/sim/<feature>/index.ts`: `register<Feature>(sim)` creates its component stores and adds systems. Commands and events are declared by augmenting `GameCommandMap` / `GameEventMap`.
2. `src/render/features/<feature>.ts`: visual factories (registered with the bridge, which pools them). Numbers come from `content` (passed to `install`), never constants in code.
3. Add a `FeatureModule` in `src/features/<feature>.ts` and list it in `src/features/index.ts` (id = flag). Add tests next to the code and a scenario in `tests/scenarios/`.

## Layer rules (enforced by dependency-cruiser)
`core` ← everything. `sim` never imports Three.js, UI, audio or render. `ui` never imports Three.js or sim internals. `dev/` is only loaded by `main.ts`. No circular imports. Non-null `!` is allowed only in ECS code (ADR 0003). Full table: BUILD_PLAN.md §4.3, and `.dependency-cruiser.cjs`.

## URL options (for testing)
`?debug=1` overlay (F3 toggles, F4 shake) · `?quality=low|medium|high` · `?light=day|golden|dusk|night|overcast` · `?seed=123` · `?device=phone|tablet|desktop` · `?flags=-player,-zombies` · `?spawns=crowd-300` · `?spawns=arena` · `?time=day|dusk|night|dawn` · `?night=first-night` · `?gore=off|low|full` · `?bench=1` · `?lookdev=1` · `?lookdev=crowd` · `?animdev=1` (the README describes each)

## Assets and performance
- **Startup JS** is everything `dist/index.html` loads before play (its entry and modulepreloads; `.size-limit.mjs`), and it's built as one chunk. Menus, views and late-game visuals are lazy chunks (ADR 0019, 0028).
- Every model is built in code from a seeded `BuildKit`, so the same seed gives the same model. New builders go in `src/assets/builders/` with a unit test (determinism, triangle budget, scale).
- Static scenery goes through `bakeStatic()` before it's added to the scene. Instanced, transparent and multi-material meshes are left as they are.
- Jointed figures that animate (Rook, Scout, survivors, Mack) go through `skinRig()`: one draw per kind of surface instead of one per body part. A sprite or mesh faded to opacity 0 still costs a draw: hide it (`visible = false`) instead.
- Per-tier budgets live in `PERF_BUDGETS` (`render/quality.ts`) and are enforced by `tests/perf/budgets.spec.ts` (the opening day), `crowd.spec.ts` (300 zombies) and `scenes.spec.ts` (a Big Night at home and a Harbor City night, B58). `tools/perf/measure.mjs` measures every heavy scene on every tier (`--profile` for the hottest functions, `--breakdown` for where the draws go); the results and what was fixed are in [`PERFORMANCE.md`](PERFORMANCE.md).
- Dynamic resolution (`render/resolution.ts`) runs on phones (down to 0.6 of the pixel ratio) and, from B58, on desktops at Medium and High (down to 0.75); never on a software renderer.
- **The canvas is never resized for dynamic resolution** (B61, ADR 0066): resizing a WebGL canvas empties it, and an empty canvas on screen is a black frame (on iOS Safari for almost every resize). Below scale 1, `WorldView.setRenderScale` draws the scene into an offscreen buffer and stretches it over the canvas (the lazy post chunk, without AO); High's post-processing scales itself. Canvas size changes go through `app/canvasSize.ts` (`DeferredSize`): asked for by resize events, the layout watcher, photo mode and the governor, applied once just before the next drawn frame, and only when the size or pixel ratio really changed. `?debug=1` shows `render.canvasResizes` and `render.scaled`; `__lastLight.renderScale(s)` pins a scale.
- The look is guarded by `tests/visual/lookdev.spec.ts`; after an intended visual change, refresh the baseline with `npx playwright test tests/visual --update-snapshots` and review the image in the PR.
- **Browsers** (B58): Playwright runs the full suite on Chromium, the phone suite on an Android phone (Chromium) and an iPhone (WebKit), and `tests/browsers/` (a short game: boot, move, build, save, reload, fight) on desktop WebKit and Firefox. Firefox runs in CI only (`FIREFOX=1` locally, once it's installed).

## Characters and crowds
- One builder makes every character, at two levels of detail: **hero** (rounded, about 2k triangles) and **crowd** (boxes, about 190). Joints follow `JOINT_NAMES`.
- Clips are joint offsets on the rest pose. The crowd bakes them into a texture at load; the shader skins each part rigidly by its joint, so a whole archetype is one draw call. Animation time is simulation time.
- **Heroes:** the ~16 zombies nearest the player are posed by an `Animator` on the CPU and written into reserved rows of the same texture (same draw call). Rook is posed by his own Animator.
- **New clips:** add to `assets/clips` (validated by tests); zombie loops go in `ZOMBIE_CLIPS` (baked), one-shots in `ZOMBIE_ACTIONS` (heroes). Check them in `?animdev=1`.
- To add a zombie look: add an archetype to `ZOMBIE_VISUALS` (content schema) and `CROWD_TINTS`. New clips go in `assets/clips` and are baked automatically.

## Build and run
| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 (debug overlay on) |
| `npm run build` / `npm run preview` | Production build into `dist/` / serve it at :4173 |
| `npm run verify` | Everything CI runs |
| `npm run maint` | The after-every-batch maintenance checks (BUILD_PLAN.md §8.2) |

## Release (B60, ADR 0065)
- `tools/build/licensesPlugin.ts` writes `THIRD_PARTY_LICENSES.txt` into every build: each `dependencies` package's version, licence and full licence text. A dependency without a licence file fails the build.
- `public/about/index.html` is the landing page (static, no JS), with screenshots in `public/about/shots/`. `npm run capture` (`tools/release/capture.mjs`) retakes them from scripted scenes on a served build; `--clips <dir>` also records WebM clips.
- `npm run smoke:live` (`tools/release/smoke.mjs`) checks a deploy as a new player: content warning → Start → HUD, the version (and `--sha`) in the build label, the about page, licences, manifest and service worker served, no page errors.
- `docs/RELEASE_NOTES.md` (features, controls, known P2 issues) and `docs/STORE_PAGE.md` (store copy for later).

## Deployment
- **Cloudflare Pages** (https://last-light-35i.pages.dev) builds `main` → production and every PR → its own preview. The build command is `npm run build` with output `dist`. The Node version comes from `.nvmrc`/`.node-version`.
- `public/_headers` sets caching: hashed assets are immutable, and HTML always revalidates.
- CI also uploads `dist/` as a downloadable artifact.
