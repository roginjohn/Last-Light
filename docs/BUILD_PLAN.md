# Last Light: Technical Build Plan

> **Status: ✅ APPROVED (2026-11-08).** Hosting: **Cloudflare Pages**. Merge rule: **Claude merges each batch PR once all checks pass.**
> This is how Claude will build *Last Light* (see [GAME_PLAN.md](GAME_PLAN.md)) from an empty repo to version 1.0 and beyond.
> Tools, services and what's needed from you are in [RESOURCES.md](RESOURCES.md). The previous version is in [`archive/BUILD_PLAN_v5.md`](archive/BUILD_PLAN_v5.md).

**Contents:** §1 Approach · §2 Technology stack · §3 Architecture · §4 Repository structure · §5 System implementation · §6 Batch roadmap · §7 Testing, QA and optimization · §8 Definition of Done and repository maintenance · §9 Documentation · §10 Limitations and risks · §11 Completed game

---

## 1. Approach

**Recommendation in one paragraph:** build a **TypeScript + Three.js** game with a strict split between a **pure simulation** (game rules, no graphics) and **presentation** (rendering, UI, audio). Organize the code as **feature modules** that each register themselves with the game. Assets (characters, buildings, props, vehicles) are made by **procedural builders in code** that match the chosen mockup-16 look, so downloads stay small and the style stays consistent. Work goes in **~60 small batches**, each of which ends with tests passing, a playable build, a cleaned-up repo and updated docs. That structure is what lets a game this large grow without being reorganized later.

**Principles**
1. **The simulation never imports Three.js, UI or audio.** Rules are testable in Node, deterministic with a seed, and ready to move to a server for co-op later.
2. **Content is data.** Items, recipes, crops, fish, zombies, vehicles, boats, events, tile kits and balance numbers live in typed data files. Tuning means editing numbers, not code.
3. **Features are modules with one entry point** (`register(game)`) behind a **feature flag**. A feature can be switched off, moved to a later update, or replaced without touching others.
4. **Communication between features goes through events and shared components,** not direct imports. Allowed dependencies are enforced automatically (§4.3).
5. **Budgets are tests.** Performance, bundle size, file size and architecture rules fail CI when broken.
6. **Every batch leaves the repo clean** (§8). No "cleanup later" debt.
7. **One seeded RNG** for everything generated, so bugs and runs can be reproduced.

---

## 2. Technology stack

Versions were checked against the npm registry on 2026-11-08. Exact versions are pinned in `package-lock.json` at B01, and upgrades happen only in their own batch.

| Area | Choice | Why this | Alternatives considered |
|---|---|---|---|
| Language | **TypeScript (strict)** | Type safety across 60 batches, autocompletion for data, safe refactoring | JavaScript (too fragile at this size) |
| Engine / renderer | **Three.js r186** (`three@0.186.x`), `WebGLRenderer` (WebGL 2) | Your requirement. The mockups and the agent skills are verified on r186. Mature, small, flexible. (r187 exists; we upgrade in a dedicated batch after checking for changes) | Babylon.js (heavier, not requested); `WebGPURenderer` (not yet worth it: custom shaders would need porting to TSL, and Safari/mobile coverage is weaker) |
| Build / dev server | **Vite** | Fast dev reloads, ES modules, code-splitting per map, worker bundling | webpack (slower, more config) |
| Simulation | **bitECS 0.4** (entity-component-system) | Data stored in typed arrays, which handles hundreds of zombies cheaply. Tiny and framework-free | Plain classes (slow at crowd scale); miniplex (object-based, slower for crowds) |
| UI | **Preact + @preact/signals**, DOM overlay | Crisp text, accessibility, easy theming (dark/light), small (~4 kB). Signals give targeted re-renders driven by events | React (bigger); canvas UI (poor accessibility and text) |
| Audio | **Plain Web Audio** (ADR 0034, B29; Howler.js was the first choice) | Groups as gain nodes, effects as buffer sources, loops crossfaded; the iOS 17+ unlock needs a few lines, and Howler's size would break the JS budget | Howler.js |
| Storage | **idb** (IndexedDB wrapper) + `CompressionStream` (gzip) | Large saves, async, transactional, works offline | localStorage (5 MB, synchronous) |
| Data validation | **valibot** | Tiny schema library. Content files are validated at build time and in tests | zod (larger) |
| Workers | Vite workers + **Comlink** | Simple async calls into workers for pathfinding, tile building and the siege sim | Raw postMessage (boilerplate) |
| Collision / raycasts | Custom grid collision + **three-mesh-bvh** for raycasts | Arcade survival needs predictable, cheap collision, not physics. BVH makes line-of-sight, camera occlusion and placement raycasts fast | **Rapier** (`@dimforge/rapier3d-compat`): kept as a **fallback for vehicles and boats only** if the custom handling fails its feel test (B35/B36). Costs ~1–2 MB of WASM |
| Model pipeline (for any external glTF) | **@gltf-transform/cli** (meshopt, KTX2), glTF 2.0 | Standard web 3D format, compressed, validated in CI | FBX/OBJ (heavier, no animation in OBJ) |
| Testing | **Vitest** (unit and simulation), **Playwright** (end-to-end, visual and performance scenes) | Fast and TypeScript-native. Playwright drives real Chromium, Firefox and WebKit in CI | Jest (slower with ESM) |
| Code quality | ESLint + typescript-eslint, Prettier, **dependency-cruiser** (architecture rules), **knip** (unused files, exports and dependencies), **size-limit** (bundle budget) | Keeps the repo clean automatically after each batch | — |
| CI/CD | **GitHub Actions** | Already part of GitHub. Runs every check and deploys builds | — |
| Hosting | **Cloudflare Pages** (decided), connected to the private GitHub repo. `main` → production URL (`*.pages.dev`), every PR → its own preview URL | Free plan covers it (500 builds/month, 20,000 files), private repo supported, a preview link per batch for review | GitHub Pages (needs a public repo or a paid plan), Netlify |
| Offline / install | PWA (service worker + manifest) via `vite-plugin-pwa` | Install to home screen, play offline | — |
| Fonts | **Outfit** (SIL OFL), already in the repo | Matches the mockups | — |

**What we deliberately don't use:** a full physics engine (cost, unpredictability), a game framework on top of Three.js (lock-in), React (size), WebGPU (compatibility), any backend at 1.0 (single-player and offline). A backend appears only for post-launch leaderboards, cloud saves and co-op.

---

## 3. Architecture

### 3.1 Layers
```mermaid
flowchart TB
  subgraph Presentation
    R[render/ · Three.js scene, camera, materials, instancing, water, VFX]
    U[ui/ · Preact HUD, menus, map screen, settings]
    A[audio/ · buses, music, SFX]
  end
  subgraph Game
    APP[app/ · bootstrap, loop, screens, feature registry]
    SIM[sim/ · ECS components + systems per feature]
    W[world/ · tiles, terrain, water, navgrid, streaming]
    S[save/ · serialize, migrate, storage]
  end
  subgraph Foundation
    C[core/ · time, RNG, events, math, pools, flags, logging]
    D[content/ · typed data + schemas]
    P[platform/ · input, storage, device caps, workers]
  end
  APP --> SIM & W & R & U & A & S
  SIM --> C & D
  W --> C & D
  R -->|reads via render bridge| SIM
  U -->|reads signals, sends commands| APP
  A -->|listens to events| C
  S --> SIM & W
```

### 3.2 The game loop
- `renderer.setAnimationLoop` drives frames. `THREE.Timer` measures time, and delta time is clamped to [0, 0.1] s.
- **The simulation runs at a fixed 20 Hz** using an accumulator. Rendering **interpolates** between the last two simulation states, so motion is smooth at 30, 60 or 144 fps.
- **Order each frame:** input → (0..n simulation ticks) → render bridge sync → camera (after targets move) → render → UI signals.
- **Hidden tab:** the loop pauses, and time doesn't jump on return.

### 3.3 Simulation (ECS)
- **Entities** are numbers. **Components** are typed-array stores: `Transform`, `Velocity`, `Health`, `Stamina`, `Needs`, `Inventory`, `Faction`, `AIBrain`, `Noise`, `LightSource`, `Interactable`, `Structure`, `PowerNode`, `Crop`, `Vehicle`, `Buoyancy` and so on.
- **Systems** are functions that run in a fixed, declared order (input → AI → movement → collision → combat → survival → building → economy → director → events).
- **Commands, not direct mutation:** the player's input and the UI emit *commands* (`Move`, `Attack`, `PlaceStructure`, `Craft`). Systems apply them. This keeps the game testable and makes co-op possible later.
- **Events** carry facts outward (`ZombieKilled`, `WallBreached`, `ItemCrafted`). HUD, audio, VFX, journal and challenges listen to events; they never read simulation internals.

### 3.4 Feature modules
Each feature (combat, farming, vehicles, ...) is a folder in `sim/` with the same shape:
```
sim/farming/
  components.ts   # ECS stores for this feature
  systems.ts      # pure functions over components
  commands.ts     # commands it accepts
  events.ts       # events it emits
  index.ts        # register(game): adds components, systems, event handlers (behind a flag)
  farming.test.ts # unit + scenario tests
```
Its data lives in `content/farming/`, its visuals in `render/features/farming/`, and its UI in `ui/features/farming/`. **Deleting a feature means deleting its folders and its line in `features.ts`.**

### 3.5 Render bridge
- Presentation code never mutates the simulation.
- The **render bridge** maps entities to visual instances (instanced slots, hero meshes) and copies the interpolated transforms and visual state (animation clip, damage flash, tint) each frame.
- Visuals are created and recycled through **pools** keyed by visual type.

---

## 4. Repository structure

### 4.1 Tree (target state; created progressively, empty folders are never committed)
```
last-light/
├─ README.md                    # what it is, how to run, feature status (generated)
├─ package.json / package-lock.json / tsconfig*.json / vite.config.ts
├─ eslint.config.js · .prettierrc · .dependency-cruiser.cjs · knip.json · .size-limit.mjs
├─ index.html
├─ public/                      # static files served as-is
│  ├─ fonts/                    # Outfit (OFL)
│  ├─ audio/{sfx,music,ambience}/   # approved, licensed audio only
│  ├─ textures/                 # small detail atlases (KTX2)
│  └─ models/                   # optional external glTF (meshopt), each with a license entry
├─ src/
│  ├─ main.ts                   # entry: boot app
│  ├─ app/                      # bootstrap, loop, feature registry, screen stack, game modes
│  ├─ core/                     # time, rng, events, ecs world, math, pools, flags, config, logger
│  ├─ platform/                 # input devices & actions, storage, device capabilities, worker bridge
│  ├─ content/                  # DATA ONLY + valibot schemas
│  │  ├─ items/ recipes/ tech/ weapons/ zombies/ crops/ fish/ vehicles/ boats/
│  │  ├─ structures/ stations/ survivors/ events/ trader/ weather/ skills/
│  │  ├─ challenges/ journal/ maps/{pinewood-hollow,harbor-city}/ balance/
│  │  └─ schemas/
│  ├─ sim/                      # rules (no three/ui/audio imports)
│  │  ├─ player/ combat/ survival/ stealth/ inventory/ scavenging/ crafting/ progression/
│  │  ├─ ai/{bt,utility,senses,flowfield}/ zombies/ director/ tides/
│  │  ├─ building/ power/ grid/ base/ survivors/ companion/
│  │  ├─ farming/ fishing/ vehicles/ boats/ water/
│  │  ├─ daynight/ weather/ radio/ trader/ objectives/ journal/ challenges/
│  │  └─ index.ts               # system order
│  ├─ world/                    # tiles, kits, generation, validation, streaming, terrain, water bodies, navgrid, map & fog
│  ├─ assets/                   # procedural builders (characters, props, buildings, vehicles, boats, crops), registry, glTF loaders
│  ├─ render/                   # renderer, camera, lighting, materials, post, quality tiers, instancing,
│  │                            #   crowd shader, decals (blood), water, vfx, bridge, debug draw
│  │  └─ features/              # per-feature visuals (farming fields, vehicle parts, ...)
│  ├─ ui/                       # theme tokens, components, hud/, menus/, map/, settings/, touch/
│  │  └─ features/
│  ├─ audio/                    # buses, music director, sfx pools
│  ├─ save/                     # schema, serialize, migrations/, storage, export
│  ├─ workers/                  # pathfinding, tile builder, siege sim
│  ├─ dev/                      # debug overlays, tuning panel, map editor, cheats (excluded from prod)
│  └─ features.ts               # the list of feature modules + flags
├─ tests/
│  ├─ e2e/                      # Playwright flows
│  ├─ visual/                   # golden screenshots
│  ├─ perf/                     # perf scenes + budgets
│  ├─ scenarios/                # headless sim scenarios (Node)
│  └─ fixtures/saves/           # one save per released save version
├─ tools/
│  ├─ mockups/                  # the existing mockup renderer (moved from docs/mockups/src in B01)
│  ├─ content-check/            # validates all content against schemas, cross-references
│  ├─ ledger/                   # updates README feature table from docs/FEATURES.md
│  └─ bake/                     # build-time bakes (crowd animation textures, asset previews)
├─ docs/
│  ├─ GAME_PLAN.md BUILD_PLAN.md RESOURCES.md
│  ├─ ARCHITECTURE.md           # how the code fits together (kept current)
│  ├─ FEATURES.md               # live feature ledger with status (F01–F68)
│  ├─ PROGRESS.md               # batch log, current state, next batch, known issues
│  ├─ CHANGELOG.md · CREDITS.md (all third-party assets + licenses)
│  ├─ adr/                      # architecture decision records (0001-..., one per decision)
│  ├─ mockups/png/              # mockup images
│  └─ archive/                  # superseded plans
└─ .github/
   ├─ workflows/ci.yml          # verify on every push/PR
   ├─ workflows/deploy.yml      # build + publish preview
   ├─ pull_request_template.md  # batch checklist
   └─ ISSUE_TEMPLATE/           # bug, feature
```

### 4.2 Naming and size rules
- **Folder names** are kebab or lowercase. Files are camelCase `.ts`. Tests sit next to the code as `*.test.ts`.
- **Each module exposes an `index.ts`.** Other modules import only from it, never from its internal files.
- **Files:** a soft limit of **400 lines** (lint warning) and a hard limit of **600** (CI error). Functions are capped by complexity rules.
- **No magic numbers in systems.** Values come from `content/balance/`.

### 4.3 Dependency rules (enforced by dependency-cruiser in CI)
| From | May import | May **not** import |
|---|---|---|
| `core/` | nothing else in `src` | everything |
| `content/` | `core/` types, `content/schemas` | sim, render, ui, audio, three |
| `sim/<feature>/` | `core/`, `content/`, `sim/ai`, shared sim components | **three**, render, ui, audio, other features' internals |
| `world/` | `core/`, `content/` | render, ui |
| `render/` | `three`, `core/`, `assets/`, read-only sim queries | ui, save |
| `ui/` | `preact`, `core/` (events/commands), signals store | three, sim internals |
| `audio/` | `core/` events, howler | sim internals, render |
| `dev/` | anything | must never be imported by non-dev code |

Also enforced: **no circular dependencies**, no unused exports or dependencies (knip), and no imports of `dev/` in production builds.

---

## 5. System implementation

### 5.1 Rendering (mockup-16 look)
- **Materials:** `MeshStandardMaterial` with **vertex colors**, flat shading on hard objects and **smooth shading on characters**, plus a shared **grain/detail texture** (a small generated atlas) for the mockup-16 surface look. Materials are few and shared, to keep draw calls low.
- **Lighting:** one **directional sun** with a **shadow frustum fitted around the camera view** (the camera angle is fixed, so one tight cascade is enough), PCF shadows, and a **hemisphere fill**. Presets: day, golden, dusk, night, overcast, plus per-map variants. **ACES tone mapping** and **linear fog** for haze.
- **Night:** floodlights are `SpotLight`s (only the nearest 2 cast shadows), with additive cone meshes for beams, emissive windows, and a capped number of `PointLight`s per tier.
- **Post-processing:** `EffectComposer` → **GTAO** (High tier) → `OutputPass`. Medium and Low skip ambient occlusion.
- **Instancing:** grass, trees, crops, props and crowds use `InstancedMesh`. Each tile's static geometry is **merged into a few draw calls**. `BatchedMesh` is used for varied static props.
- **Decals:** blood pools and splats, noise rings, build grids, puddles. Pooled quads, with fades handled by a shader uniform.
- **Water:** described in §5.15.
- **Quality tiers** (Low/Medium/High/Auto) control render scale, shadows, grass density, light counts, post-processing and view distance. **Adaptive resolution** steps by 0.25 based on sustained frame time, with hysteresis.

### 5.2 Camera
- A perspective "isometric feel" rig: fixed 45° yaw, pitch and FOV from settings, and an orthographic mode.
- **Movement:** frame-rate-independent smoothing toward Rook with a deadzone and look-ahead, zoom bands (explore vs. build/defend), and map-edge clamping.
- **Visibility:** occluding walls and roofs **cut away or dither out** (§5.11).
- **Shake** uses the trauma model on a camera offset, never on the character.

### 5.3 Characters and animation
- **Style:** segmented low-poly characters exactly like mockup 16, built by `assets/builders/characters` (Rook, the zombie types, survivors, Scout). Each character has a joint hierarchy (hips, spine, head, arms, forearms, legs, shins).
- **Animation clips are data:** joint-rotation keyframes in TypeScript (idle, walk, run, sprint, crouch-walk, swing (per weapon class), shove, dodge, hit, stagger, pry, build, carry, swim, drive, row, cast/reel, death variants, zombie lunge/claw/bang-on-wall). A **procedural layer** adds lean, look-at, breathing and hit flinch.
- **Hero characters** (Rook, Scout, survivors, the nearest ~16 zombies) are posed on the CPU from the clips, with blending and item attachment (weapons, fishing rod).
- **Crowds:** the same clips are **baked at build time into an animation texture**. Each zombie archetype is **one instanced draw call**: a vertex shader reads each body part's joint transform from the texture using per-instance clip, time and speed. This is "rigid-part skinning", which suits segmented characters perfectly and makes 300+ animated zombies cheap.
- **Optional later:** glTF characters with `AnimationMixer` if the art direction ever changes. The bridge abstracts the visual type, so nothing else changes.

### 5.4 Collision, physics and interaction
- **Static world:** colliders come from builder metadata (AABBs and oriented boxes). They're stored in a **uniform spatial hash** per tile. Walls and structures register and unregister colliders when built or destroyed.
- **Characters:** circle-vs-box collision with sliding. **Agent separation** (boids-style) for crowds. Zombies push against walls and deal damage on contact.
- **Raycasts:** **three-mesh-bvh** on static geometry for line of sight, camera occlusion, placement checks and ground height.
- **Projectiles** (arrows, bullets, throwables) step on the sim tick with segment tests. Throwables follow ballistic arcs. Fire and toxic clouds are area effects on the grid.
- **Vehicles:** an arcade **raycast vehicle** (4 suspension rays, grip and slip curves, steering speed curve), running in the 20 Hz sim with interpolation.
- **Boats:** kinematic, with **4-point buoyancy** from the same wave function as the water shader, plus drag and thrust.
- **Fallback:** if either fails its feel gate, Rapier is adopted **for vehicles and boats only** (recorded in an ADR).
- **Interaction:** an `Interactable` component (kind, duration, noise, tool requirement, prompt text). The nearest valid one inside a radius and facing cone gets a **hold-to-interact ring**. Interactions run as timed actions that combat and damage can interrupt.

### 5.5 World generation and map management
- **Map definition** (`content/maps/<map>/`): a 12 × 12 tile grid of tile-kit IDs plus seeds; the **road graph**; **water bodies** (river splines, lake and sea polygons, depth); the **power grid graph** (substations, lines); **POIs**, masts, signature sites, spawn rules; and danger rings.
- **Tile kits:** authored JSON (layout, props, containers, colliders, nav hints). The **dev map editor** (`src/dev/map-editor`, B31) places kits and props and exports JSON.
- **Seeded variation:** Poisson-disc prop scatter, loot rolls, decay variants, parked cars.
- **Validation (in tests and at load):** BFS reachability on the nav grid (doors, keys before locks), safe spawn, no loot inside colliders, no blocked roads unless intended. A tile that fails is a test failure, never a player problem.
- **Terrain:** per-tile heightmaps (49 × 49) with shared edges, vertex-colored ground types, and roads, paths and fields as decal meshes.
- **Streaming rings:**
  - **Active 3 × 3:** full simulation and full visuals.
  - **Near 5 × 5:** visuals plus a reduced 5 Hz simulation.
  - **Far:** data only. Hordes and tides are abstract entities.

  Tile geometry is **built in a worker** (transferable buffers) to avoid frame hitches. Leaving tiles are **disposed** (geometry, materials, textures).
- **Persistence:** each tile stores a **delta** (looted containers, built or destroyed structures, crops, dropped items). Only deltas are saved.
- **Map screen:** the diorama style (mockups 05/32), drawn from the same map data, with fog of war, markers, "track on map", tides and the grid overlay.

### 5.6 Player, survival and stealth
- **Player controller:** commands from input actions, a stamina model, dodge invulnerability frames, input buffering (~120 ms), and crouch.
- **Needs** (`sim/survival`): decay rates from balance data, activity and weather multipliers, graded thresholds, regeneration when fed and safe, an infection timer (Hard flag). Death drops a backpack entity at the death spot and respawns Rook at home.
- **Noise and light grids** (`sim/stealth`): low-resolution per-tile grids updated each tick. Emitters include footsteps, actions, engines, gunfire and alarms. AI senses read these grids directly. Takedowns are a contextual command against unaware targets.

### 5.7 Combat
- **Weapons are data:** damage, reach, arc, stamina, durability, noise, knockback, armor modifiers.
- **Swing hit detection:** an arc sweep against nearby agents (spatial hash) on the impact frame.
- **Damage pipeline:** armor → damage type → stagger → death. Every hit emits an event, which drives VFX (blood tier from settings), SFX, hit-stop and damage numbers.
- **Ranged:** projectiles (§5.4). Ammo is recovered or crafted.
- **Durability and repair** use crafting recipes.

### 5.8 Zombie AI, hordes, director and tides
- **Behavior trees** per archetype (`sim/ai/bt`) with a blackboard. Multi-frame actions return *Running*.
- **Utility scoring** (`sim/ai/utility`) picks targets from response curves (distance, wall HP, light, noise age), with hysteresis.
- **Senses:** sight cones (shorter at night, in fog and in rain), hearing from the noise grid, light avoidance and slowdown.
- **Navigation:** a 1 m nav grid per tile, **flow fields** in a worker for shared targets (player, noise, weakest wall), A* for one-off paths, stuck timers, and incremental rebuilds when structures change. The same check provides **maze safety** for building.
- **Simulation LOD:** full 20 Hz near the player, 5 Hz flow-field following further out, abstract far away. Decision ticks are staggered across zombies.
- **Night director** (`sim/director`): builds waves from night number, defense rating, recent noise and map rules on a **sawtooth curve**. It also produces the dusk forecast, Big Nights, the bell, breach costs, and the **siege simulation** when Rook is away (runs in a worker).
- **Horde Tides** (`sim/tides`): map-level entities moving along a road and terrain graph, attracted by lures and powered zones and blocked by deep water and broken bridges. They become real zombies only near the player.

### 5.9 Building, power and the base
- **Building:** a grid plus **sockets** on structure definitions; a ghost preview with validation (overlap, ground, build area, cost, **maze safety** as a synchronous flood fill around home, ADR 0020); tiers, upgrade, demolish and repair; a defense rating computed from wall HP, traps and light coverage.
- **Power** (`sim/power`): a graph of sources (generator: fuel; solar: daytime; batteries) and consumers (floodlights, sprinklers, electric fences), with a load budget. Cables are structures.
- **Base levels** (`sim/base`): wall footprint limits, bed count, and unlocks per level. Visual upgrades are driven from level data.
- **Outposts:** a small wall budget, bed and stash, a fast-travel node. The island outpost is a flag on a water-locked outpost spot.

### 5.10 Inventory, crafting, progression and economy
- **Inventory:** slot-based containers (backpack, stash, vehicle and boat cargo, station buffers). All transfers are **atomic operations** with capacity checks. Equipment slots modify stats.
- **Crafting:** recipes reference stations and tech nodes (a tech tree, validated as acyclic in tests). A **craft queue** runs per station over simulation time, so stations keep working while you're away. "Track on map" queries loot tables for likely sources.
- **Progression:** XP from events; skill trees as data (perks are modifiers registered by ID); blueprints; account profile (cross-map carry-over).
- **Trader:** schedule, stock tables per visit, prices from balance data, trust 1–5.
- **Radio:** daily event selection from seeded weighted tables, gated by mast count. Events are feature-owned handlers (supply drop → loot entity + noise; distress → recruitable survivor).

### 5.11 Interiors and visibility
- Buildings are tagged with roof and upper-floor meshes. When Rook is inside, roofs fade out (shader dither), and walls between the camera and Rook dither.
- Interior volumes reduce rain and noise and change the ambience.

### 5.12 Farming and fishing
- **Farming** (`sim/farming`): plots are entities (crop type, stage, growth progress, water 0–1, soil 0–3, health). Growth ticks in game time. Rain and sprinklers add water, heat removes it, frost and storms deal damage, trampling comes from zombie contact, crows are small agents chased by Scout or scarecrows. **Rendering:** instanced meshes per crop type and stage, sharing the grass wind shader; far fields collapse to slabs (LOD).
- **Fishing** (`sim/fishing`): spots are water-body cells with species tables (biome, time, weather, depth). The cast → bite → tension minigame is a small deterministic state machine (fish profiles: sweet-spot width, dart pattern, pull). Traps and nets roll on day ticks. **Rendering:** a catenary line, bobber and ripple decals, and fish-shadow instances under the water plane.

### 5.13 Browser and device compatibility
- **Required:** WebGL 2, ES2022, IndexedDB. Feature detection at boot shows a clear message if something is missing.
- **Supported (tested in CI where possible):** latest 2 versions of Chrome, Edge and Firefox; Safari 17+ (macOS); iOS Safari 17+; Android Chrome. The CI matrix runs Playwright on Chromium, Firefox and WebKit. **Real-device checks** (your phone and laptop) happen at gates.
- **Mobile:** landscape only, with a "rotate your phone" card in portrait; safe-area insets; 44 px touch targets; memory budgets (iOS kills tabs over roughly 1.5 GB); audio unlock on first touch. **Details, approved 2026-11-08: [`MOBILE_PLAN.md`](MOBILE_PLAN.md).** Targets are iPhone 13 to 17 on iOS 17+ (all iOS browsers are WebKit). Layout floor 712 × 327 pt (Safari landscape on the 13 mini), reference 852 × 393 (MOBILE_PLAN §2). Viewport `dvh`, `visualViewport` resizes, page zoom blocked on the game surface, PWA manifest for full screen (§3).
- **Storage:** `navigator.storage.persist()` request, export/import for safety.

### 5.14 Performance
- **Targets:** Low 30 fps (older laptops, budget phones), Medium 60/30 fps (laptop integrated graphics / mid-range phones), High 60 fps (desktop GPUs). Budgets are in §7.4.
- **Techniques:**
  - instancing and merging; the crowd animation texture
  - simulation LOD; workers for pathfinding, tile building and siege
  - pools for zombies, projectiles, decals, damage numbers and audio
  - **no per-frame allocations** in hot loops
  - capped lights; one shadow cascade
  - texture-light art (vertex colors); code-split maps; lazy-loaded audio
- **Process (profile first):** reproduce the worst case → check the CPU/GPU split → fix the biggest cost (prefer doing less work) → re-measure → lock it in with a budget test.

### 5.15 Water, vehicles and boats (details)
- **Water:**
  - **Surfaces:** a per-tile water plane with gentle vertex waves, a depth tint from a baked depth texture, shore foam from a baked distance field, and Fresnel reflection with the environment. **No planar reflections.**
  - **Rivers** are spline meshes with scrolling flow normals. Low tier uses flat color.
  - **Gameplay data:** a depth query (`waterDepthAt(x, z)`) serves swimming, boats, zombie blocking and fishing.
- **Part-slot system** (shared by vehicles and boats, `sim/vehicles/parts`): a chassis or hull defines slots (required or optional), parts have type, quality and durability, and stats are computed from the installed parts. The garage and dock UIs are two views of the same system.
- **Vehicle simulation:** fuel use per meter, noise emission, damage on ramming (limited by a mass ratio, so Brutes stop you), headlights as light sources, trailers as attached cargo entities.
- **Boat simulation:** buoyancy, a stamina or fuel drive, capsize risk from storm waves and load, mooring at docks. The trawler is an outpost on a boat.

### 5.16 Save and load
- **What's saved:**
  - **profile:** settings, account progression, cosmetics, challenges
  - **per map slot:** world seed, tile deltas, entities (Rook, survivors, Scout, vehicles, boats, structures, crops, containers), day/time/weather, director state, objectives, journal
- **Format:** JSON with a `version` field, gzip-compressed via `CompressionStream`, in IndexedDB stores (`profile`, `slots`, `tiles`).
- **Safety:**
  - **atomic writes:** a single transaction writes the new save and keeps the **previous good save as a backup**
  - **loading:** validate (valibot) → migrate (a `save/migrations/NNN.ts` chain) → construct
  - **fallback** to the backup on error
- **Autosave** at safe points (sleep, dawn, entering an outpost), never mid-combat. A separate manual slot. **Export/import** as a file.

### 5.17 UI and UX
- **Preact components** on a DOM overlay, using **theme tokens** (CSS variables) for **Dark/Light/Auto** and opacity.
- **Screen stack** (game, pause, inventory, crafting, map, settings, dawn report, trader, garage/dock, journal, photo mode).
- **The HUD subscribes to events** via signals and never polls the simulation.
- **Layout:** anchored, with a reference-resolution scaling policy and safe areas. **Size classes** (`phone-landscape`, `phone-portrait`, `tablet`, `desktop`) come from a `layout` signal in `platform/device`; components choose their variant, and tokens set sizes (MOBILE_PLAN §5).
- **Input:** full keyboard/gamepad focus navigation; a touch layer with a floating stick, an action arc, a context button and camera gestures (MOBILE_PLAN §4).
- **Text:** all strings in `ui/strings/en.ts` (English at 1.0, ready for translation).
- **Accessibility:** colorblind-safe icons, text scale, reduced motion and flashing, subtitles.

### 5.18 Input
- **Actions, not keys:** bindings per device (keyboard/mouse, gamepad via the Gamepad API, touch).
- **Correct handling:** edge vs. held input, stick deadzones, input buffering.
- **Rebinding** UI with conflict detection, saved in the profile. Prompts follow the last-used device.
- **Touch** is one more source of the same actions and `FrameInput` (`platform/touch/`). Each finger keeps the role it started with until it lifts. Aim assist for touch is a read-only query over the sim's agent grid. The input mode (touch vs. keyboard/mouse) follows the last input used.

### 5.19 Audio
- **Buses** are Web Audio gain nodes (Master ← Music, SFX, Ambience, UI, Voice), with volumes in dB and ducking via a sidechain-style envelope.
- **Music director:** vertical stems faded by a smoothed threat value with hysteresis, and section changes on bar boundaries.
- **SFX pools** with pitch and volume variation, plus 3D panning for nearby sources.
- **Gameplay noise is separate from audio:** a sound being audible doesn't make it "noise".

---

## 6. Batch roadmap

**Format of every batch:** Goal · Build · Depends on · Delivers · Tests · Done when. Every batch also passes the standard **Definition of Done and maintenance** (§8), which isn't repeated in each entry. **Gates (G)** are where you play the build and decide go / fix / change.

```mermaid
flowchart LR
  M0[M0 Foundations B01–B05] --> M1[M1 Core fight B06–B11] --> M2[M2 Loop B12–B21] --> M3[M3 Vertical slice B22–B30] --> M4[M4 World & travel B31–B39] --> M5[M5 Depth B40–B51] --> M6[M6 Polish & launch B52–B60] --> P[Post-launch P01–P11]
```

### M0 · Foundations
**B01 · Repository scaffold and CI**
- **Goal:** a clean, enforced project skeleton.
- **Build:**
  - Vite + TypeScript strict + Three.js r186
  - ESLint/Prettier, Vitest, Playwright, dependency-cruiser, knip, size-limit
  - `npm run verify`; CI workflow; **Cloudflare Pages config** (build command `npm run build`, output `dist`, Node 22, SPA headers and caching via `public/_headers`); build artifacts as a backup
  - PR and issue templates; `docs/ARCHITECTURE.md`, `FEATURES.md`, `PROGRESS.md`, `CHANGELOG.md`, `CREDITS.md`, `adr/0001-stack.md`
  - **move the mockup tooling to `tools/mockups/`**
- **Depends on:** this plan approved.
- **Delivers:** a "Hello, Last Light" lit cube page.
- **Tests:** CI green; a dependency-rule violation fails CI (proven with a temporary test).
- **Done when:** a clean clone → `npm ci && npm run verify && npm run dev` works.

**B02 · Engine core**
- **Goal:** the runtime foundation.
- **Build:** app bootstrap; renderer; `setAnimationLoop` + `Timer`; fixed 20 Hz accumulator + interpolation; event bus; seeded RNG; ECS world; feature registry and flags; input actions (keyboard/mouse); screen stack skeleton; device capability detection; quality tier presets; debug overlay (fps, draw calls, triangles, sim ms).
- **Depends on:** B01.
- **Delivers:** an empty world with a moving test entity.
- **Tests:** loop determinism (the same seed gives the same state after N ticks); the event bus; RNG reproducibility.
- **Done when:** interpolation is smooth at 30/60/144 Hz in a test and the hidden tab doesn't jump.

**B03 · Look, camera and asset builders**
- **Goal:** the mockup-16 look in the real engine.
- **Build:**
  - the camera rig (perspective/ortho, follow, zoom, clamp, shake)
  - lighting presets, fitted shadows, fog, tone mapping, GTAO (High)
  - the grain/detail material
  - **the procedural builder framework**: the mockup kit ported to typed builders (terrain, road, house, props, trees, characters)
  - a test scene recreating mockup 16
- **Depends on:** B02.
- **Delivers:** the G0 look scene.
- **Tests:** a visual golden screenshot compared with the mockup-16 composition (tolerance); builder unit tests (bounds, triangle counts).
- **Done when:** side by side with mockup 16 it reads as the same style.

**B04 · Content and data layer**
- **Goal:** data-driven everything.
- **Build:** valibot schemas; content loader; `tools/content-check` (schemas + cross-references); balance tables; initial data stubs (items, weapons, zombies); the sim/render bridge and visual pools.
- **Depends on:** B02.
- **Delivers:** entities spawned from data and visible through the bridge.
- **Tests:** content validation in CI; a broken reference fails CI.
- **Done when:** adding an item means editing a data file only.

**B05 · Crowd rendering**
- **Goal:** answer "can the browser handle hordes?"
- **Build:** segmented character rig; clip data format; the animation-texture bake (`tools/bake`); the instanced crowd shader; 300 walking zombies; a **perf scene** per tier in CI (draw calls, triangles, simulation ms).
- **Depends on:** B03, B04.
- **Delivers:** a 300-zombie scene.
- **Tests:** perf budgets (§7.4); a visual check.
- **Done when:** under budget in CI, and **G0: you open it on your devices** (look, smoothness, lowest device → O3).

### M1 · Core fight
**B06 · Rook controller**
- **Goal:** movement that feels good.
- **Build:** move, sprint, crouch, dodge (invulnerability frames), stamina, collision (spatial hash, sliding), camera follow and look-ahead, input buffering.
- **Depends on:** B05.
- **Delivers:** walk around the mockup-16 street.
- **Tests:** collision unit tests; a movement scenario (no wall tunneling at max speed).
- **Done when:** there's no jitter at low or high fps, and Rook can't pass through walls.

**B07 · Animation system**
- **Goal:** living characters.
- **Build:** clip library (locomotion, swing, hit, dodge, pry, build, death, zombie set); blending; procedural layers; hero CPU posing; item attachment.
- **Depends on:** B05, B06.
- **Delivers:** an animated Rook and zombies.
- **Tests:** clip data validation; no NaN poses; bake stays in sync with clips.
- **Done when:** every listed clip plays and blends without popping.

**B08 · Melee combat and gore**
- **Goal:** the core verb.
- **Build:** weapon data; swing arcs; damage pipeline; knockback and stagger; durability; feedback tiers (trauma shake, hit-stop, particles, damage numbers); **blood sprays, pools and fade; the Off/Low/Full setting**; pools for everything.
- **Depends on:** B07.
- **Delivers:** fighting a test zombie.
- **Tests:** damage math; durability; hit-stop doesn't block input; gore setting respected.
- **Done when:** hits read clearly and nothing allocates per hit.

**B09 · Zombie AI v1**
- **Goal:** zombies that hunt.
- **Build:** behavior trees + blackboard; utility targeting; senses (sight, basic hearing); nav grid; flow-field worker; stuck handling; Walker and Runner archetypes; simulation LOD hooks.
- **Depends on:** B08.
- **Delivers:** zombies chase, surround and attack.
- **Tests:** BT unit tests; a flow-field scenario (100 agents reach the goal with no stuck agents after 60 s).
- **Done when:** behavior is stable with 300 agents within budget.

**B10 · Walls, breach, repair, first night**
- **Goal:** the defense fantasy.
- **Build:** wall structures with HP; zombies attack walls; breach; repair action; a simple wave spawner; death → backpack drop → respawn at home.
- **Depends on:** B09.
- **Delivers:** defend a wall against 2 waves.
- **Tests:** a breach scenario; backpack recovery.
- **Done when:** one night plays start to finish.

**B11 · HUD v1 and settings**
- **Goal:** readable and configurable.
- **Build:** Preact overlay; theme tokens **Dark/Light/Auto + opacity**; vitals, weapon, quickbar, damage numbers; **quick settings** (blood, camera mode, FOV, zoom, shake, graphics tier, night pause); first-launch **content warning + parental lock**; pause; settings persistence.
- **Depends on:** B08, B10.
- **Delivers:** mockup-06/16-style HUD in game.
- **Tests:** UI unit tests; settings persist across reload; keyboard focus navigation.
- **Done when:** **G1: is the fight fun?** You play it, and we fix before moving on.

### M2 · The loop
**B12 · Day/night cycle**
- **Goal:** the rhythm.
- **Build:** clock; phases; lighting transitions; dusk build slow-down hook; dawn trigger; clock HUD.
- **Depends on:** B11.
- **Delivers:** a full cycle.
- **Tests:** phase timing; lighting presets interpolate.
- **Done when:** a cycle feels right at default length.

**B13 · Items and inventory**
- **Goal:** carrying things.
- **Build:** item data; stacks; backpack (12); equipment; quickbar 1–5; stash container; atomic transfers; drag/drop UI (mockup 08 layout).
- **Depends on:** B04, B11.
- **Delivers:** a working inventory.
- **Tests:** transfer atomicity, capacity, stacking.
- **Done when:** no item can be duplicated or lost (fuzz test).

**M1 · Mobile foundations** *(added 2026-11-08, [MOBILE_PLAN.md](MOBILE_PLAN.md) §8.4)*
- **Goal:** the game is playable on an iPhone.
- **Build:**
  - device profile and layout signal; viewport, safe areas, touch hygiene, PWA manifest
  - touch controls (floating stick, action arc, context button, quickbar tap, camera turn and pinch, aim assist)
  - camera turning on desktop too
  - compact HUD and clickable top-right buttons
  - rotate card
  - mobile quality tier with iOS detection, pixel-ratio cap, dynamic resolution, frame cap
  - Chromium mobile + WebKit iPhone Playwright projects, multi-touch e2e, hit-target audit for the HUD
- **Depends on:** B13.
- **Delivers:** mockups 36, 37, 43.
- **Tests:** touch e2e (move + attack at once, sprint, camera turn and pinch), hit-target audit, orientation, desktop suites unchanged.
- **Done when:** a day/night cycle is playable by touch on iPhone 13 Pro Max and 17 Pro Max (your devices), and desktop works as before.

**M2 · Mobile menus and gates**
- **Goal:** every existing screen works by touch.
- **Build:**
  - pause rail + settings sheet (both platforms); touch-control settings
  - phone inventory (tap-then-act, long-press drag)
  - content warning sizes; scroll-safety rules
  - mobile visual goldens and perf budgets; the audit on every screen
  - iPhone checklist + preview QR code in the PR description; ADRs
- **Depends on:** M1.
- **Delivers:** mockups 38, 42.
- **Tests:** audit on every screen in every mobile project; scroll vs. gameplay; orientation in menus.
- **Done when:** every B01–B13 screen passes the audit, and the mobile definition of done (§8.1) is in force.

**B14 · Scavenging**
- **Goal:** looting the world.
- **Build:** containers; gather nodes (trees, rocks, scrap); weighted drop tables; tool tiers (crowbar/axe/pickaxe/wrench); hold-to-interact with noise; restock and regrowth.
- **Depends on:** B13.
- **Delivers:** a lootable street.
- **Tests:** drop table distribution; tool gating.
- **Done when:** scavenging feeds the inventory.

**B15 · Noise, light and stealth**
- **Goal:** sound and light as systems.
- **Build:** noise and light grids; emitters; AI hearing and sight using them; crouch; silent takedowns; flashlight and batteries; noise ring HUD.
- **Depends on:** B09, B14.
- **Delivers:** sneak or be heard.
- **Tests:** hearing scenarios; takedown rules (not on Brutes).
- **Done when:** the "?" and "!" markers match AI state.

**B16 · Survival meters**
- **Goal:** needs that matter but don't nag.
- **Build:** food, water, stamina, health regen rules; graded consequences; eat/drink; warning states; infection (Hard flag).
- **Depends on:** B13.
- **Delivers:** survival HUD.
- **Tests:** decay and threshold math; never instant death.
- **Done when:** default rates are tuned for one cycle.

**B17 · Building v1**
- **Goal:** build mode.
- **Build:** grid + sockets; ghost validation; costs; demolish and repair; wall and gate tiers; **maze-safety** check (a synchronous flood fill, ADR 0020); defense rating; weakest wall.
- **Depends on:** B10, B13.
- **Delivers:** mockup-07-style build mode.
- **Tests:** placement validity; maze safety; refund math.
- **Done when:** you can build and upgrade a compound.

**B18 · Crafting v1**
- **Goal:** turning loot into tools.
- **Build:** recipes; tech tree (validated acyclic); stations (workbench I, sawhorse, kitchen); craft queues over simulation time; crafting UI; "track on map" hook.
- **Depends on:** B13, B17.
- **Delivers:** a crafting screen.
- **Tests:** atomic crafting; the "no room" case; queues advance while away.
- **Done when:** loot → craft → build works.

**B19 · Night director**
- **Goal:** nights with shape.
- **Build:** sawtooth curve; dusk forecast; 2–3 waves; Big Night every 7th; **ring the bell**; breach costs; next-wave card.
- **Depends on:** B12, B17.
- **Delivers:** varied nights.
- **Tests:** director output for nights 1–30 stays within bands (scenario).
- **Done when:** forecast matches what spawns.

**B20 · Dawn report and progression**
- **Goal:** reasons to keep going.
- **Build:** dawn report; XP; 4 skill trees (data); perk modifiers; blueprints.
- **Depends on:** B19.
- **Delivers:** mockup-11-style dawn and skills.
- **Tests:** perks apply and stack correctly.
- **Done when:** the loop closes.

**B21 · Save/load v1**
- **Goal:** never lose progress.
- **Build:** schema; IndexedDB; gzip; atomic write + backup; autosave rules; migrations framework; export/import; first save fixture.
- **Depends on:** B13–B20.
- **Delivers:** continue a game after reload.
- **Tests:** round-trip equality; corruption → backup; fixture loads.
- **Done when:** **G2: play 3–4 cycles across reloads.**

### M3 · Vertical slice
**B22 · Tiles and streaming**
- **Goal:** the open-world backbone.
- **Build:** tile format; kit assembly; seeded variation; validators; worker tile builder; streaming rings; dispose; terrain heightmaps; tile deltas; home tile + 2 neighbors.
- **Depends on:** B21.
- **Delivers:** walk across 3 tiles without hitches.
- **Tests:** validators; no leak across 50 load/unload cycles (memory test).
- **Done when:** a seamless crossing within budget.

**B23 · Power, traps and the Brute**
- **Goal:** the night toolkit.
- **Build:** generator (fuel), solar, battery, cables, load budget; floodlights (capped shadowed spots); traps (spike, barbed, tripwire alarm); Brute (gate targeting).
- **Depends on:** B17, B19.
- **Delivers:** mockup-14-style night defense.
- **Tests:** power graph; trap damage and rearm; Brute targeting.
- **Done when:** losing the generator matters.

**B24 · Scout the dog**
- **Goal:** the companion.
- **Build:** quadruped rig and clips; BT; command wheel (follow, stay, guard, lure, fetch); nose and guard barks; bond and hunger; never dies.
- **Depends on:** B09, B15.
- **Delivers:** mockup-17 behavior.
- **Tests:** command scenarios; Scout never reaches 0 HP (state machine test).
- **Done when:** Scout is useful, not annoying.

**B25 · Radio events v1**
- **Goal:** daily variety.
- **Build:** radio bench; seeded weighted event tables; supply drop, horde warning, weather report; event UI (mockup 19).
- **Depends on:** B18, B19.
- **Delivers:** morning radio.
- **Tests:** event selection reproducible by seed.
- **Done when:** each day offers 2–3 events.

**B26 · Water v1**
- **Goal:** lake and river.
- **Build:** water shader (waves, depth tint, foam); depth queries; wading and swimming; zombies blocked by deep water; Mirror Lake + a river segment; fish shadows.
- **Depends on:** B22.
- **Delivers:** water that looks and plays right.
- **Tests:** depth query; swim rules; visual golden.
- **Done when:** zombies can't follow you into deep water.

**B27 · Fishing v1**
- **Goal:** the second food source.
- **Build:** rods and bait; cast/bite/tension state machine; **quick-fish**; river and lake species; fish log; smoker.
- **Depends on:** B26, B18.
- **Delivers:** mockup-28-style fishing.
- **Tests:** minigame state machine; species tables.
- **Done when:** fishing feels fair and quick-fish works.

**B28 · Farming v1**
- **Goal:** the third food source.
- **Build:** garden beds; seeds; plant, water, harvest; growth stages (instanced); 4 starter crops; rain watering.
- **Depends on:** B18, B12.
- **Delivers:** a growing garden.
- **Tests:** growth math; water decay; harvest yields.
- **Done when:** a bed sustains part of your food.

**B29 · Audio**
- **Goal:** sound and music.
- **Build:** buses; Web Audio engine (ADR 0034; Howler was dropped); SFX pools with variation; ambience by biome and time; adaptive music stems; ducking; **approved CC0 sound pack** (see RESOURCES).
- **Depends on:** B11.
- **Delivers:** the game sounds alive.
- **Tests:** bus routing; music state hysteresis; loudness check script.
- **Done when:** you approve the mix at the gate.

**B30 · Slice polish**
- **Goal:** "it feels like Last Light".
- **Build:** the compound matches mockups 30/33 in the v3 look; **roof cut-away and wall dither**; interiors; VFX polish; perf pass.
- **Depends on:** B22–B29.
- **Delivers:** the vertical slice.
- **Tests:** visual goldens; perf budgets.
- **Done when:** **G3 sign-off.**

### M4 · World and travel
**B31 · Pinewood Hollow full map**
- **Goal:** the whole first map.
- **Build:** all tile kits (town, farmland, forest, highway, gas stop, clinic, quarry, campground, mast sites, substations); 12 × 12 layout; danger rings; landmarks; **dev map editor**.
- **Depends on:** B22, B30.
- **Delivers:** explore all 144 tiles.
- **Tests:** every tile validates; full-map streaming soak test.
- **Done when:** no unreachable or broken tile.

**B32 · Map screen and fog of war**
- **Goal:** knowing where you are.
- **Build:** diorama-style map (mockup 05/32 style) from map data; fog of war; markers; track on map; objectives panel; minimap.
- **Depends on:** B31.
- **Delivers:** the map screen.
- **Tests:** fog reveal persists in saves.
- **Done when:** you can navigate by map.

**B33 · Coast, marsh, flooded town, islands, the Drowned**
- **Goal:** all the water bodies.
- **Build:** Gull Bay coast, the lighthouse isle, offshore wrecks (containers), reed marsh, Flooded Lowtown, Mirror Lake island; the Drowned; storm waves.
- **Depends on:** B26, B31.
- **Delivers:** mockup-24 world.
- **Tests:** depth map validation; Drowned behavior.
- **Done when:** every water area is reachable by the intended means.

**B34 · Garage and part slots**
- **Goal:** vehicle building.
- **Build:** the shared **part-slot system**; part quality and durability; the Garage station (base level 3); bicycle (craft); pickup (restore); garage UI (mockup 25).
- **Depends on:** B18, B31.
- **Delivers:** build a pickup from parts.
- **Tests:** stats from parts; required-slot rules.
- **Done when:** a scavenged pickup is assembled.

**B35 · Driving**
- **Goal:** vehicles that feel good.
- **Build:** raycast vehicle; fuel use; engine noise; limited ramming (mass ratio, wear); headlights; trailer; motorbike; vehicle HUD; parked-vehicle damage at night.
- **Depends on:** B34.
- **Delivers:** drive across the map.
- **Tests:** handling regression scenarios; fuel math.
- **Done when:** **driving feel gate with you** (if it fails: ADR → Rapier for vehicles).

**B36 · Dock, raft, rowboat**
- **Goal:** getting on the water.
- **Build:** Dock station; raft craft; rowboat restore; buoyancy; rowing on stamina; mooring; boat cargo.
- **Depends on:** B33, B34.
- **Delivers:** cross the river by boat.
- **Tests:** buoyancy stability; mooring.
- **Done when:** **boat feel gate**.

**B37 · Motorboat and wrecks**
- **Goal:** the open sea.
- **Build:** outboard parts; motorboat; boat HUD (mockup 24); wreck salvage; access to the lighthouse isle.
- **Depends on:** B36.
- **Delivers:** reach Relay Mast 4.
- **Tests:** fuel and range; salvage tables.
- **Done when:** the sea route works.

**B38 · Outposts, fast travel, siege simulation**
- **Goal:** a bigger footprint.
- **Build:** claimable outposts (12 × 12 wall budget, bed, stash); fast travel (day only); the island outpost; **siege simulation worker** for when you're away at night.
- **Depends on:** B31, B21.
- **Delivers:** stay out overnight safely or unsafely.
- **Tests:** siege outcomes match a simulated real night within bands.
- **Done when:** staying out is a real choice.

**B39 · Campaign, masts, modes**
- **Goal:** a winnable game.
- **Build:** relay masts (5, one on the isle); signal %; Final Night; rescue ending; Campaign/Endless/Custom setup; radio channels unlocked by masts.
- **Depends on:** B37, B38.
- **Delivers:** a full Pinewood run.
- **Tests:** campaign completion scenario (scripted bot run in sim).
- **Done when:** **G4: you finish a short campaign.**

### M5 · Depth
**B40 · Survivors**
- **Goal:** a living base.
- **Build:** recruitment via distress calls; 7 roles; needs, beds and mood; job BTs; injuries; roster UI (mockup 18).
- **Depends on:** B25, B23.
- **Delivers:** up to 4 survivors.
- **Tests:** role effects; neglect → half effect, never leave.
- **Done when:** survivors matter at dawn.

**B41 · Wandering trader**
- **Goal:** an economy outlet.
- **Build:** Mack's schedule; stock tables; trust 1–5; trade UI; radio announcement.
- **Depends on:** B38, B25.
- **Delivers:** mockup-19 trading.
- **Tests:** never sells walls or relay parts; prices from balance data.
- **Done when:** trading balances droughts.

**B42 · Full farming**
- **Goal:** long-term food and fuel.
- **Build:** fields outside walls; soil ★–★★★; compost; sprinkler (power); greenhouse winter flag; scarecrow and crows; trampling; all 8 crops; **oil press → biodiesel**; flax → cloth; herbs → medicine; seed store.
- **Depends on:** B28, B23.
- **Delivers:** mockup-27 farming.
- **Tests:** growth with weather; biodiesel works in vehicles.
- **Done when:** a farm can carry the late game.

**B43 · Full fishing**
- **Goal:** the full fishing system.
- **Build:** all species (coast, deep, marsh, night); lures; traps; cast net; spear; junk and treasure (bottles → lore, cases → blueprints); fish oil; cleaning table.
- **Depends on:** B27, B37.
- **Delivers:** the full fish log.
- **Tests:** species availability rules.
- **Done when:** every species is catchable as designed.

**B44 · Weather and hazards**
- **Goal:** a world with moods.
- **Build:** rain, fog, storm, heat, clear, with all gameplay effects; 5-day forecast; lightning knocks out floodlights (lightning rod); fire spread; cold and heat; toxic zones + masks.
- **Depends on:** B23, B42.
- **Delivers:** mockup-20 weather.
- **Tests:** effect modifiers; fire spread bounded; forecast accuracy.
- **Done when:** weather changes plans.

**B45 · The full zombie roster**
- **Goal:** threat variety.
- **Build:** Crawler, Screamer, Bloater, horde boss; evolving zombies (night 15/20/25); roaming hordes on the map.
- **Depends on:** B19, B33.
- **Delivers:** mockup-10 roster.
- **Tests:** each type's counter works (scenario per type).
- **Done when:** nights 1–30 show the intended variety.

**B46 · Rekindle the Grid**
- **Goal:** unique feature A.
- **Build:** substations and lines graph; repairs; powered zones (streetlights, pumps, freezers, fences, charging); outages as radio events; night-map overlay; emissive far-light rendering.
- **Depends on:** B23, B31, B25.
- **Delivers:** mockup-29 lit corridors.
- **Tests:** graph connectivity; pump fuel only when powered.
- **Done when:** the night map visibly lights up.

**B47 · Horde Tides**
- **Goal:** unique feature B.
- **Build:** tide entities; movement on the road/terrain graph; forecast; lures (alarms, fireworks, radio, boat horn, pumpkins); blocked by water; blowing bridges; powered-zone attraction; near-player materialization.
- **Depends on:** B46, B33, B35, B42.
- **Delivers:** steer a tide.
- **Tests:** tide pathing scenarios; can't cross deep water.
- **Done when:** a tide can be steered away from home.

**B48 · Signature sites**
- **Goal:** set-piece exploration.
- **Build:** water treatment plant and police station; lock-and-key; teach → test rooms; safe rooms; reachability CI.
- **Depends on:** B31, B45.
- **Delivers:** 2 sites.
- **Tests:** key-before-lock validator.
- **Done when:** both are completable.

**B49 · Shipyard, trawler, full vehicles**
- **Goal:** the late-game travel tier.
- **Build:** Shipyard location; 3-day trawler restoration; mobile outpost; net winch; full boat upgrades (hull, motors, sail, crates, hook, spotlight, paint and name); van, armored truck; vehicle customization (paint, decals, armor, floodlights).
- **Depends on:** B37, B35, B43.
- **Delivers:** mockups 25/26 complete.
- **Tests:** upgrade stat math; trawler outpost save/load.
- **Done when:** the full roster works.

**B50 · Full weapons**
- **Goal:** the combat toolkit.
- **Build:** bow, crossbow, slingshot, pistol, shotgun, rifle; throwables (bottle, firecracker, molotov, pipe bomb); mods; forge.
- **Depends on:** B08, B15.
- **Delivers:** the full weapon roster.
- **Tests:** guns emit noise that pulls hordes; ammo crafting.
- **Done when:** every weapon has a niche.

**B51 · Base levels and decor**
- **Goal:** visible home progress.
- **Build:** base levels 1–5 footprints and visuals; bunkhouse; second floor; roof mast; decor; med station; radio bench full.
- **Depends on:** B40, B17.
- **Delivers:** mockup 30/33 base.
- **Tests:** level unlock rules.
- **Done when:** **G5: full campaign with all systems.**

### M6 · Polish and launch
**B52 · Harbor City**
- **Goal:** map 2.
- **Build:** city tile kits; verticality (rooftop bases, interiors); ziplines; smoke and fire; Screamer signature; map rule module; **account-wide carry-over**.
- **Depends on:** B51.
- **Delivers:** a second campaign.
- **Tests:** all tiles validate; carry-over rules.
- **Done when:** the Harbor City campaign is finishable.

**B53 · Journal and challenges**
- **Goal:** long-term goals.
- **Build:** notes, photos and tapes (~40 per map); stash clues; set rewards; lineman logbook; 3 daily + 2 weekly offline seeded challenges; cosmetics.
- **Depends on:** B52.
- **Delivers:** mockup-22 screens.
- **Tests:** date-seeded challenges are reproducible.
- **Done when:** journal sets complete.

**B54 · Photo mode**
- **Goal:** shareable moments.
- **Build:** free camera; filters; time of day; poses; hide HUD; frame and logo; PNG capture.
- **Depends on:** B30.
- **Delivers:** mockup 21.
- **Tests:** capture works in all supported browsers.
- **Done when:** shots save correctly.

**B55 · Mobile polish** *(re-scoped 2026-11-08: the mobile foundations moved to M1/M2)*
- **Goal:** the best version on every supported phone.
- **Build:** real-device performance tuning across iPhone 13–17; iPad layout polish; Android Chrome check; battery profiling; optional offline-ready app.
- **Depends on:** M2 and every UI batch (each is built mobile-ready).
- **Delivers:** mockups 12, 36–43 at full fidelity across the game.
- **Tests:** the full mobile suite plus a device-lab pass.
- **Done when:** a full campaign is playable on your iPhones at the agreed frame rates.

**B56 · Accessibility and input**
- **Goal:** everyone can play.
- **Build:** rebinding; gamepad; colorblind cues; text scale; reduced motion and flashing; subtitles; focus navigation everywhere.
- **Depends on:** B11.
- **Delivers:** an accessibility menu.
- **Tests:** axe checks on menus; gamepad-only e2e.
- **Done when:** the accessibility list (GAME_PLAN §18) is complete.

**B57 · Balance**
- **Goal:** right difficulty and economy.
- **Build:** a dev tuning panel; a simulated-night harness; economy curves; "can this wall hold" tool; difficulty presets.
- **Depends on:** B51.
- **Delivers:** balance report.
- **Tests:** harness runs 100 seeded campaigns headless.
- **Done when:** win rates and night outcomes are within target bands.

**B58 · Performance and PWA**
- **Goal:** runs everywhere.
- **Build:** full perf pass on all tiers; adaptive resolution tuning; PWA offline; save migration fixtures for every version; browser matrix.
- **Depends on:** B52–B57.
- **Delivers:** perf report.
- **Tests:** all budgets; offline e2e; migration tests.
- **Done when:** budgets pass in CI and on your devices.

**B59 · Onboarding and bug bash**
- **Goal:** release quality.
- **Build:** tutorial on Pinewood (teach → test); tooltips; fix P0/P1 bugs; content complete.
- **Depends on:** B58.
- **Delivers:** a release candidate.
- **Tests:** full regression suite; new-player playtest (you).
- **Done when:** no P0/P1 bugs.

**B60 · Release**
- **Goal:** ship 1.0.
- **Build:** production build; Cloudflare Pages production (optionally a custom domain); store or landing page (itch.io if chosen); credits and licenses; trailer captures; `v1.0.0` tag.
- **Depends on:** B59.
- **Delivers:** the public game.
- **Tests:** smoke on the live URL.
- **Done when:** **G6: you sign off** (GAME_PLAN §21).

### Post-launch
Each update is a mini-milestone that goes through the same batch process.

| Batch | Goal | Depends on | Needs |
|---|---|---|---|
| P01 | Seasons | B44, B42 | — |
| P02 | Hard mode, permadeath, weekly seeded runs, **leaderboards** | B57 | A small backend (RESOURCES §4) |
| P03 | Frostline Pass (warmth rule, Frostbitten, blizzards) | B52 map framework | — |
| P04 | Saltmarsh Bayou (rising water, stilt bases) | B33, B49 | — |
| P05 | Dust Basin (water scarcity, heat, Burrower, sandstorms) | B44 | — |
| P06 | **Co-op (2 players, Jess)** | Command-driven sim (B02 onward) | Authoritative server hosting |
| P07 | Island start (Custom) | B38 | — |
| P08 | Cloud saves | B21 | Backend + auth |
| P09 | Quarantine Zone, Island Chain | P03–P05 | — |
| P10 | Community seeds and map editor (player-facing) | B31 editor | — |
| P11 | Desktop / Steam build | B60 | Steamworks account (O5) |

**Estimated volume:** 60 batches to 1.0, plus 15–25% for gate feedback. The calendar time depends mostly on review speed: about 3 batches a week ≈ 5–6 months, about 1 a week ≈ 14 months. These are estimates, re-forecast in `PROGRESS.md` after every milestone.

---

## 7. Testing, QA and optimization

### 7.1 Test layers
| Layer | Tool | What | When |
|---|---|---|---|
| Static | TypeScript strict, ESLint, Prettier | Types, style, complexity, max file size | Every commit (CI) |
| Architecture | dependency-cruiser, knip | Layer rules, cycles, unused files, exports and dependencies | Every commit |
| Content | `tools/content-check` | Schemas, cross-references, tech tree acyclic, tile validators | Every commit |
| Unit | Vitest | Pure functions and systems | Every commit |
| Simulation scenarios | Vitest (Node, headless sim) | "100 zombies vs. wall", "night 7 forecast", "campaign bot run", "siege sim" | Every commit (fast set), nightly (long set) |
| End-to-end | Playwright (Chromium, Firefox, WebKit) | Boot, new game, move, fight, build, save, reload | Every PR |
| Visual | Playwright screenshots | Golden scenes per milestone look, with tolerance | Every PR |
| Performance | Playwright perf scenes | Draw calls, triangles, simulation ms, JS heap, bundle size | Every PR |
| Saves | Fixture loading | Every released save version loads | Every PR |
| Accessibility | axe-core on menus | Contrast, labels, focus | Every PR touching UI |
| Manual | Gate playtests (you) | Fun, feel, readability, real-device fps | Each gate |

### 7.2 Determinism
Simulation tests use fixed seeds and a fixed timestep, so a failing scenario can always be replayed exactly. Bugs found in play are reproduced as scenario tests before they're fixed.

### 7.3 Bug severity
| Level | Meaning |
|---|---|
| **P0** | Crash, save loss, softlock |
| **P1** | Progression blocker, major feature broken |
| **P2** | Noticeable bug with a workaround |
| **P3** | Cosmetic |

P0 and P1 bugs are fixed in the current or next batch. All open bugs are listed in `PROGRESS.md` (and in GitHub Issues if you enable them).

### 7.4 Performance budgets (placeholders, confirmed at G0)
| Budget | Low | Medium | High |
|---|---|---|---|
| Target fps (real device) | 30 | 60 (laptop) / 30 (phone) | 60 |
| Draw calls | < 80 | < 150 | < 250 |
| Triangles on screen | < 100k | < 250k | < 500k |
| Simulation time per tick (300 zombies) | < 4 ms | < 4 ms | < 4 ms |
| JS heap | < 200 MB | < 300 MB | < 400 MB |
| Initial download (core + Pinewood) | < 15 MB | same | same |
| Startup JS, brotli (everything `index.html` loads before play; ADR 0019 and 0028; 240 kB since B21, ADR 0024) | ≤ 240 kB | same | same |
| All JS incl. lazy chunks, brotli | ≤ 280 kB | same | same |

**Mobile tier** (approved 2026-11-08, MOBILE_PLAN §6). The floor is the iPhone 13 (A15):
- 60 fps exploring, ≥ 30 fps in the worst horde, with a 30 fps battery-saver option
- ≤ 120 draw calls, ≤ 250k triangles
- simulation < 3 ms per tick
- tab memory < 900 MB (iPhone 13) / < 1.2 GB (15 and later)
- pixel ratio ≤ 2 with dynamic resolution 0.6–1.0

**Limitation:** CI runs a software GPU, so it **can't measure real fps.** CI enforces the *countable* budgets (draw calls, triangles, simulation ms, heap, size). **Real fps is measured on your devices** with the built-in benchmark button (it reports results to copy into PROGRESS.md).

### 7.5 Optimization routine (every perf-affecting batch)
Reproduce the worst case → profile (CPU/GPU split) → fix the single biggest cost → re-measure → add or adjust a budget test → note it in PROGRESS.md.

---

## 8. Definition of Done and repository maintenance (after every batch)

### 8.1 Batch Definition of Done
A batch is done only when **all** of these hold:
1. **Goal and "done when" met.** The feature is behind its flag and registered in `src/features/`.
1b. **Works on desktop and mobile** (from M1 on). Any UI it adds ships both layouts. The mobile Playwright projects (Chromium iPhone emulation + WebKit) and the hit-target audit pass. The iPhone checklist on the Cloudflare preview is done on your devices (iPhone 13 Pro Max, 17 Pro Max), or you explicitly defer it.
2. **`npm run verify` passes:** typecheck, lint, format, dependency rules, knip, content check, unit tests, scenario tests, e2e, visual goldens, perf budgets, size budget.
3. **New code has tests.** Every new system has unit tests, and gameplay rules have at least one scenario test.
4. **Earlier features still work:** the full regression suite passes. If a golden screenshot changed intentionally, it's re-approved, and the reason is noted.
5. **Playable build:** the PR's **Cloudflare Pages preview URL** works, and screenshots are in the PR. After merging, production (`main`) is updated automatically.
6. **Docs updated** (§9).

### 8.2 Maintenance checklist (run at the end of EVERY batch)
**Automated** (`npm run maint`; CI repeats it):
- [ ] knip: no unused files, exports or dependencies
- [ ] dependency-cruiser: no rule violations or cycles
- [ ] no files over the hard size limit; complexity warnings reviewed
- [ ] unused assets check (`public/` files not referenced by content or builders)
- [ ] `npm audit` (production dependencies): no high or critical issues
- [ ] bundle size report vs. the last batch
- [ ] feature ledger sync: `docs/FEATURES.md` statuses → README table (`tools/ledger`)

**Manual review** (by me, recorded in the PR):
- [ ] folder and file structure still matches §4. New files are in the right module
- [ ] no duplicated logic (search for similar functions; extract to `core/` or the owning module)
- [ ] temporary code, debug logs, TODOs without an issue, and commented-out blocks removed
- [ ] public module APIs (`index.ts`) are minimal and documented
- [ ] content and balance values live in `content/`, not hard-coded
- [ ] integration check: new events and commands are used by the intended listeners; flags default correctly
- [ ] dependencies: any new package is justified in an ADR, pinned, and its license is recorded

**Documentation and record:**
- [ ] `PROGRESS.md`: what was done, decisions, known issues, next batch, updated forecast
- [ ] `FEATURES.md` statuses, README feature table, `CHANGELOG.md` entry
- [ ] `ARCHITECTURE.md` updated if structure or flows changed; new ADR for any significant decision
- [ ] `CREDITS.md` updated for any new third-party asset
- [ ] commit message: `B07: animation system — clips, blending, crowd bake` plus a body listing changes, with the required attribution lines
- [ ] one PR per batch using the template (goal, changes, tests, screenshots, maintenance checklist ticked). Milestone ends are tagged (`m0`, `m1`, …)

### 8.3 Git workflow
- **`main`** is always releasable and protected (please enable branch protection, RESOURCES §6).
- **Each batch** is developed on its own branch and merged by **squash-merge PR**. **Standing rule (approved): Claude merges once all checks pass** (CI green + Cloudflare preview built). If any check fails, I fix it in the same batch and never merge red.
- **Branch names:** this environment assigns the working branch name per session. When I can choose, batches use `batch/B07-animation`.
- **Releases** are tagged with semantic versions (`v0.1.0` at G1 … `v1.0.0` at G6).
- **Session continuity:** every session starts by reading `PROGRESS.md`, the last ADRs and `FEATURES.md`, so the next batch picks up exactly where the last ended.

---

## 9. Documentation

| Document | Purpose | Updated |
|---|---|---|
| `README.md` | What it is, how to run and test, feature status table, links | Every batch |
| `docs/GAME_PLAN.md` | Design source of truth | When design decisions change (with your approval) |
| `docs/BUILD_PLAN.md` | This plan | When the process or roadmap changes |
| `docs/RESOURCES.md` | Tools, services, access needs | When a tool or service changes |
| `docs/ARCHITECTURE.md` | Code map, data flow, module APIs, how to add a feature | When structure changes |
| `docs/FEATURES.md` | Live ledger F01–F68 with status (Planned / In progress / Done / Moved) | Every batch |
| `docs/PROGRESS.md` | Batch log, current state, known issues, next steps, forecast | Every batch |
| `docs/adr/NNNN-*.md` | Why significant decisions were made | Per decision |
| `docs/CHANGELOG.md` | User-visible changes per version | Every batch |
| `docs/CREDITS.md` | Every third-party asset, source, license | When assets are added |
| Code comments | Why, not what; public APIs documented with TSDoc | Ongoing |

---

## 10. Limitations and risks (stated up front)

| Limitation / risk | Impact | How we handle it |
|---|---|---|
| **I can't feel fun or game feel** | High | Gates G1–G6 with you; debug overlays and captures; tuning panel |
| **I can't test on your real devices** | Med | You run the in-game benchmark at gates; CI covers browsers with a software GPU |
| **CI can't measure real fps** | Med | Countable budgets in CI; real fps from your devices |
| **Sessions start fresh** | Med | Small batches; PROGRESS.md, ADRs and the ledger read first |
| **Art is procedural** (by design, mockup 16) | Low | Matches the chosen style; external glTF possible later via the bridge |
| **Audio quality depends on licensed packs** | Med | Several sound sites are blocked here; needs your download or approval (RESOURCES §3) |
| **Music needs a source decision** (O6) | Med | CC0 placeholder until decided |
| **Hosting:** the repo is private and Pages is off (verified) | Med | Decision O2 before B01's deploy step; builds as artifacts until then |
| **Scope is large** (60 batches) | High | Flags + ledger + cut order; nothing is dropped, only moved to P-batches |
| **Vehicle and boat feel in the browser** | Med | Dedicated feel gates in B35/B36; Rapier fallback |
| **Mobile Safari memory and tab kills** | Med | Heap budgets, frequent safe autosave, Low tier |
| **Co-op, leaderboards and cloud saves need servers and cost** | Med (post-launch) | Out of 1.0 scope; planned as P-batches with a hosting decision |
| **Third-party versions move** (e.g. three r187 is already out) | Low | Pinned; upgrades in dedicated batches with full regression |

---

## 11. What "completed game" means
See **GAME_PLAN.md §21**. In short: every 1.0 feature in the ledger is Done, both campaigns are finishable, budgets are met, there are no P0/P1 bugs, saves migrate, accessibility has shipped, docs and credits are current, it's published and tagged `v1.0.0`, and you've signed off at G6.
