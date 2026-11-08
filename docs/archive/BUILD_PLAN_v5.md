# Last Light: Build Plan (how Claude will code it)

> Companion to [`GAME_PLAN.md`](GAME_PLAN.md) §12. **Status: plan only, no game code yet.** Work starts at batch **B01** when you say go.

---

## 1. Why batches (yes, it's the best way)

Building in **small, complete batches** fits how I work and how you review:

| Reason | What it means in practice |
|---|---|
| **Each session starts fresh for me** | One batch fits in one session. It finishes with everything committed, a progress note, and a working build. Nothing is ever left half-done between sessions. |
| **You judge feel, I can't** | Each batch ends with something you can open and try. Problems get caught after one batch, not ten. |
| **Small changes are safer** | Each batch is one pull request with a clear goal, so it's easy to review, test and roll back. |
| **The order matters more than the dates** | If the core fight isn't fun at gate G1, we fix it before building farms and boats on top of it. |

**The rule:** after every batch **the game still runs**, the tests pass, and the build is playable in the browser.

---

## 2. How one batch works

```mermaid
flowchart LR
  A["1 · Batch brief<br/>goal, scope, done-when"] --> B["2 · Code<br/>+ unit tests"]
  B --> C["3 · Checks<br/>lint · types · tests · perf scene"]
  C --> D["4 · Playable build<br/>preview link + screenshots"]
  D --> E["5 · Log<br/>PROGRESS.md + notes"]
  E --> F["6 · Pull request<br/>you review / merge"]
  F --> A
```

1. **Batch brief.** At the top of the session I write the goal, what's in and out of scope, and the "done when" checks into `docs/PROGRESS.md`.
2. **Code** the feature, with **unit tests** for the simulation logic (combat math, crafting, growth timers, buoyancy and so on).
3. **Automatic checks:** TypeScript strict mode, lint, Vitest unit tests, a Playwright smoke test (the game boots and a scene renders), and a **perf scene** that records frame time, draw calls and triangles against the budget for each quality tier.
4. **Playable build:** CI deploys a preview to **GitHub Pages**, and I attach screenshots or short captures (the same headless setup that made the mockups).
5. **Log:** `PROGRESS.md` gets what was done, what's next, known issues, and any decisions I made (short *ADRs*, decision records in `docs/adr/`).
6. **Pull request** for the batch. You can merge it yourself, or tell me to. **Milestone gates** (G0–G6) are where I really need you to play.

**Batch size:** one focused feature, usually touching 3–15 files. If a batch grows too big, I split it and say so. I won't stretch it.

---

## 3. Code structure

```
last-light/
├─ index.html                # boots the game
├─ src/
│  ├─ main.ts                # app entry: renderer, loop, screen stack
│  ├─ core/                  # fixed-step loop (20 Hz) + Timer, events bus, seeded RNG, input actions
│  ├─ render/                # renderer, iso camera, lighting presets, quality tiers, materials,
│  │                         #   water shader, VAT crowds, decals (blood, rings), post (GTAO)
│  ├─ world/                 # tiles, tile kits, streaming rings, terrain, water bodies, map/fog of war
│  ├─ sim/                   # ECS (bitECS): components + systems; no Three.js imports here
│  │  ├─ ai/                 # behavior trees, utility scoring, flow fields (worker)
│  │  ├─ combat/ survival/ building/ crafting/ farming/ fishing/
│  │  ├─ vehicles/ boats/ grid/ tides/ weather/ radio/ survivors/ companion/
│  ├─ content/               # DATA ONLY: items, recipes, crops, fish, vehicles, boats, zombies,
│  │                         #   events, tile kits (JSON/TS + schema validation)
│  ├─ assets/                # procedural model builders (ported from the mockup kit) + later glTF
│  ├─ ui/                    # Preact HUD + menus, dark/light theme, settings, screen stack
│  ├─ audio/                 # Web Audio buses, adaptive music, SFX pools
│  ├─ save/                  # versioned saves, migrations, IndexedDB, export/import
│  └─ workers/               # pathfinding, tile decode, siege sim
├─ tests/                    # unit (Vitest) + e2e/perf (Playwright)
├─ docs/                     # GAME_PLAN, BUILD_PLAN, PROGRESS, adr/, mockups/
└─ .github/workflows/        # CI: checks + Pages deploy
```

**Rules I'll follow throughout**
- **The simulation never touches rendering.** `sim/` has no Three.js imports. That makes logic testable, keeps performance predictable, and leaves co-op possible later.
- **Content is data.** Crops, fish, recipes and vehicles live in `content/`. Balancing means editing numbers, not code.
- **One seeded RNG** for anything generated, so runs and bugs can be reproduced.
- **Every big feature has a flag** (`features.ts`). The cut order in GAME_PLAN §12 becomes "turn a flag off", not "rip out code".
- **Budgets are tests.** If a batch makes the perf scene slower than its tier budget, CI fails and I fix it in that batch.
- **Pinned versions:** Three.js **r186** (0.186.x) and TypeScript strict. I upgrade only on purpose, in a batch of its own.

**Art and audio while coding:** models start as **procedural low-poly builders** (the mockup kit, ported to TypeScript), so the game looks like the mockups from day one. glTF models can replace them one by one later. Audio uses **CC0 sound packs** that you approve, wired into the bus and mixing system from the start.

---

## 4. Milestones and batches

Each milestone ends with a **gate (G)** where you play the build and decide go / fix / change.

### M0 · Foundations
| Batch | Delivers |
|---|---|
| B01 | Repo scaffold: Vite + TS strict + Three.js r186, lint, Vitest, Playwright, CI, GitHub Pages deploy |
| B02 | Engine core: renderer, isometric-feel camera, fixed-step loop, input actions, event bus, quality tiers |
| B03 | World look: terrain tile, sun/shadow/fog presets, the procedural prop kit ported from the mockups, water v0 |
| B04 | **Crowd spike:** 300 animated instanced zombies plus a perf scene in CI (answers "can the browser handle hordes?") |

**G0:** open the link on your devices. Does it match **mockup 16 (the chosen look)**? How smooth is it?

### M1 · Core fight
| Batch | Delivers |
|---|---|
| B05 | Rook controller: move, sprint, crouch, dodge, stamina, camera follow |
| B06 | Melee combat: crowbar swings, hit feedback tiers, blood and the gore setting |
| B07 | Zombie AI v1: Walker and Runner, behavior tree + flow fields |
| B08 | Walls, breach and repair, one night wave at a wall |
| B09 | HUD v1: dark/light theme, quick settings menu, damage numbers |

**G1:** is the fight fun? This is the most important gate.

### M2 · The loop
| Batch | Delivers |
|---|---|
| B10 | Day/night cycle and lighting phases |
| B11 | Inventory, containers, scavenging with noise |
| B12 | Survival meters (food, water, graded consequences) |
| B13 | Building v1: grid, sockets, ghost placement, costs |
| B14 | Crafting v1: stations, tech DAG, atomic crafts |
| B15 | Dawn report, XP, skills v1 |
| B16 | Save/load v1 (versioned), settings persistence |

**G2:** play 3–4 day/night cycles. Does the loop hold up?

### M3 · Vertical slice
| Batch | Delivers |
|---|---|
| B17 | Tile system + streaming, home tile + 2 neighbor tiles |
| B18 | Noise and light grids, Brute, traps, generator power |
| B19 | Scout the dog |
| B20 | Radio events v1 |
| B21 | Garden-bed farming v1 |
| B22 | Water v1 (lake, river, swimming) + fishing v1 |
| B23 | Audio system + approved CC0 sound pass |
| B24 | Art polish: the compound matches mockup 30 |

**G3:** does it feel like *Last Light*?

### M4 · World and travel
| Batch | Delivers |
|---|---|
| B25 | Full Pinewood Hollow tile kits, seeded variation + validation |
| B26 | Map screen + fog of war |
| B27 | Coast, marsh, Flooded Lowtown, the Drowned |
| B28 | Garage, part slots, bicycle + pickup |
| B29 | Driving model, fuel, motorbike |
| B30 | Dock, raft, rowboat, buoyancy |
| B31 | Motorboat, boat HUD, offshore wrecks |
| B32 | Outposts + fast travel |
| B33 | Relay masts + Final Night (the campaign can be finished, thinly) |

**G4:** explore the whole map and finish a short campaign.

### M5 · Depth
| Batch | Delivers |
|---|---|
| B34 | Survivors (roles, needs, jobs) |
| B35 | Wandering trader |
| B36 | Full farming: fields, soil, weather, oil press → biodiesel |
| B37 | Full fishing: species, gear, traps, smoker |
| B38 | Weather effects + forecast |
| B39 | Rekindle the Grid |
| B40 | Horde Tides |
| B41 | Crawler, Screamer, Bloater, evolving zombies, night director |
| B42 | Signature sites + roof cut-away |
| B43 | Shipyard + trawler, van + armored truck, visible base levels |

**G5:** a full campaign, start to finish.

### M6 · Polish and launch
| Batch | Delivers |
|---|---|
| B44 | Harbor City (map 2) |
| B45 | Journal + challenges |
| B46 | Photo mode |
| B47 | Mobile touch controls |
| B48 | Accessibility, rebinding, gamepad |
| B49 | Balance pass + in-game tuning tools |
| B50 | Perf pass on all tiers, PWA, save migrations |
| B51 | Release: itch.io page, landing page, trailer captures |

**G6:** launch.

**Post-launch** (each a small milestone): seasons, hard mode + leaderboards, maps 3–5, co-op (the largest; needs a server).

**About 51 batches to launch.** Expect **+15–25%** for fixes and changes from your gate feedback, which is normal and good. Calendar time depends mostly on review speed: at about **3 batches a week** that's roughly **4–5 months**, and at **1 a week** about a year. These are estimates, not promises. I'll update them in `PROGRESS.md` as we go.

---

## 5. What I need from you

| When | What |
|---|---|
| Once, before B01 | Enable **GitHub Pages** for this repo (Settings → Pages → Source: GitHub Actions) so every batch gets a playable link |
| Each gate (G0–G6) | Play the build for 15–30 minutes, tell me what feels wrong, and decide go / fix / change |
| Each batch (optional) | Glance at the PR screenshots and merge, or tell me to merge |
| Occasionally | Approve sound packs, names and any scope changes, and test on your phone or an older laptop |

---

## 6. Risks of an AI-built project, and how I handle them

| Risk | Mitigation |
|---|---|
| I lose context between sessions | `PROGRESS.md` + ADRs + small batches. Every session starts by reading them |
| Code quality drifts | TypeScript strict, tests per system, lint in CI, and the sim/render split enforced by the folder rules |
| It looks or plays "off" and I can't feel it | Your gates. Debug overlays (AI state, noise radius, flow fields) and recorded captures help you point at problems |
| Performance creeps down | Perf scenes per tier in CI fail the batch |
| Scope creep | Feature flags + the cut order. New ideas go into a backlog section in `PROGRESS.md`, not into the current batch |

---

## 7. First steps when you say "go"

1. **B01:** scaffold, CI and a Pages deploy that shows a lit test scene.
2. **B02–B03:** the camera, loop and world look, so you can compare it with mockup 16.
3. **B04:** the crowd spike, our first hard technical question.
4. **Gate G0** with you.
