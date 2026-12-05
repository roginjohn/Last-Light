# Performance report (B58)

> The perf pass of B58 · Performance and PWA (BUILD_PLAN §6, ADR 0063): every heavy scene on every quality tier, measured, fixed where over budget, and kept there by tests. Real frame rates come from your devices (the B55 device-lab list in PROGRESS); this report is what can be measured here.

## How it was measured
- **The tool:** `tools/perf/measure.mjs` against the production build (`npm run build && npm run preview`). Each scene loads with `?debug=1&seed=7&quality=<tier>`, runs for a few seconds of game time (25 for nights, so the waves are out), then samples the game's own stats for two seconds:
  - draw calls and triangles of the last frame, every pass counted (shadow maps, AO, output);
  - the game's smoothed main-thread time per frame (sim included), and the sim's time per tick;
  - geometries and textures alive, and the JS heap.

  `--profile` adds a CPU profile of each scene, named through the build's source maps; `--breakdown` counts where a frame's draw calls go, main and shadow passes apart (`__lastLight.drawBreakdown()`, which needs `?debug=1`).
- **The machine:** this container. Chromium renders WebGL in software (SwiftShader), so frame times here are for comparing tiers and builds, not frame rates. A 640×360 viewport, as in the CI perf tests: what is drawn depends on the view, not the pixels.
- **The scenes:**

  | Scene | What it is |
  |---|---|
  | home-day | the opening: home by day (`?time=day`) |
  | far-view | the same, zoomed fully out |
  | big-night | a Big Night at home (`?time=night&day=7`), 25 s in |
  | late-night | night 21, Rook level 4, the grid relit (every streetlight, charger and pump on) |
  | harbor-day / harbor-night | Harbor City by day, and night 7 there |
  | crowd-300 | the B05 stress scene: 300 zombies, zoomed out |

- **The budgets** (`PERF_BUDGETS`, `render/quality.ts`; unchanged by this pass):

  | Tier | Draw calls | Triangles | Sim ms/tick | Heap MB | Target fps |
  |---|---|---|---|---|---|
  | Low | 80 | 100k | 4 | 200 | 30 |
  | Mobile | 120 | 250k | 3 | 300 | 60 |
  | Medium | 150 | 250k | 4 | 300 | 60 |
  | High | 250 | 500k | 4 | 400 | 60 |

## Before: what B57 shipped
Draw calls and triangles per scene and tier (**bold**: over budget):

| Scene | Low | Mobile | Medium | High |
|---|---|---|---|---|
| home-day | 43 · 37k | 80 · 108k | 83 · 121k | 167 · 305k |
| far-view | 64 · 40k | 120 · 124k (at the limit) | 122 · 136k | 247 · 350k |
| big-night | 62 · 45k | **122** · 119k | 119 · 125k | 234 · 291k |
| late-night | 71 · 51k | **144** · 131k | 133 · 140k | **262** · 338k |
| harbor-day | 51 · 34k | 99 · 84k | 101 · 85k | 205 · 181k |
| harbor-night | 63 · 36k | **124** · 87k | 127 · 89k | **279** · 189k |
| crowd-300 | 55 · 91k | 89 · 174k | 92 · 232k | 182 · 449k |

- **Triangles, the sim and the heap were well within budget everywhere.** The sim took 0.3–1.6 ms a tick (the 300 crowd the most), against 3–4 ms; the heap was 38–61 MB, against 200–400.
- **Draw calls were the problem: four scenes over, all at night, on Mobile and High.** Mobile draws about twice Low's count (one sun shadow pass); High adds a floodlight's shadow pass. Both multiply every object that costs more than one draw.

## What was found
`--breakdown` on the worst scenes (late night and Harbor City at night, Mobile and High) named the objects. Every mesh costs a draw in the main pass and another in each shadow pass it casts into: one sun shadow on Mobile, Medium and High, plus a floodlight's on High. So an object made of many meshes costs several times over.

| Object | Meshes (each drawn once per pass) | Why |
|---|---|---|
| Mack (the trader) | about 20 | His figure is built from body parts, each a mesh. Survivors were the same. |
| A grid charger | 7 | Post, cabinet, panel, three cells and a cable. Freezers, pumps and downed poles too. |
| Weapon effects | 15 (every tier) | The muzzle flash, blast flashes and smoke, and firecracker sparks: sprites faded to opacity 0, which still draw. |
| Rook's dropped backpack | 4 | Pack, flap and straps. |
| Yard-light poles | 4 each | Post, arm, lamp head and lens. |
| The flashlight beam | 1 | Faded out when the light is off, still drawn. |

The CPU profile found one more: **the first frames of a night on High spent nearly 90% of their time reading shader logs.** Three.js reads back every new shader's compile log by default, which turns each compile (the night's new lights) into a full stall.

The profiles also show garbage collection at 3–41% of the sampled time, varying from tier to tier in the same scene: a major collection landing in the two-second window, not steady churn. It is noted here, not chased (see *Open*).

## What changed
1. **Mack and the survivors are skinned** (`skinRig`, as Rook and Scout already were): the jointed figure still poses each part, and one merged mesh per kind of surface draws them (about 20 meshes → 2).
2. **The grid's props are baked** (`bakeStatic`, coarse): each charger, freezer, pump and downed pole is one or two meshes, and every yard-light pole on the map is one batch.
3. **Rook's dropped backpack is baked**: one draw.
4. **Faded-out effects are hidden**: the weapon sprites and the flashlight beam are `visible = false` while their opacity is 0.
5. **Shader logs are read only on the dev server** (`renderer.debug.checkShaderErrors`): a shipped build no longer stalls on each new shader.
6. **Adaptive resolution, tuned:**
   - **Desktops scale too.** Medium and High now follow the frame pace like phones do (B55 had it on phones only), so a laptop's integrated GPU on a big screen, or a hot laptop on battery, drops resolution before it drops frames, and climbs back when it can.
   - **A floor per tier** (`minScale`): phones go down to 0.6 of their pixel ratio (a 3× screen at 2× still looks sharp there), desktops to 0.75, where a big screen still reads clean.
   - **Never on a software renderer** (a VM, CI, a blocked GPU), where nothing it dropped would bring frames on time.

## After
Draw calls and triangles after the fixes (the same scenes, seed and viewport). The B57 count is in brackets where it changed by more than a few:

| Scene | Low | Mobile | Medium | High |
|---|---|---|---|---|
| home-day | 42 · 37k | 79 · 109k | 82 · 122k | 165 · 307k |
| far-view | 48 · 41k (64) | 100 · 125k (120) | 102 · 136k (122) | 207 · 351k (247) |
| big-night | 51 · 46k (62) | 93 · 121k (122) | 95 · 129k (119) | 181 · 293k (234) |
| late-night | 57 · 52k (71) | 99 · 127k (144) | 106 · 152k (133) | 205 · 343k (262) |
| harbor-day | 47 · 34k | 92 · 84k (99) | 94 · 85k (101) | 191 · 181k (205) |
| harbor-night | 55 · 37k | 98 · 89k (124) | 101 · 91k (127) | 197 · 190k (279) |
| crowd-300 | 38 · 91k | 73 · 175k | 76 · 232k | 152 · 450k (182) |

- **Every scene is within every budget on every tier.** The worst on each tier is now 57 of 80 draws on Low, 100 of 120 on Mobile, 106 of 150 on Medium and 207 of 250 on High: at least 17% headroom everywhere, where four scenes were over.
- **Night scenes lost 20–30% of their draws** (late night on Mobile 144 → 99, Harbor City at night on High 279 → 197). Day scenes changed little: Mack, the survivors and the night's effects are what got cheaper.
- **Triangles are unchanged** (baking and skinning merge meshes; they don't simplify them).
- **The sim** stayed at 0.4–0.9 ms a tick (1.5–1.9 ms with 300 zombies), and **the heap** at 38–69 MB.
- **Frame times** (software rendering, so for comparison only) are 5–12 ms in every scene but one. The table's run was built just before the shader-log fix, and a Big Night on High measured 85 ms in it: the night's new lights compiling shaders, as in *What was found*. With the fix, the same scene measured 11 ms.

## Tests that keep it there
- **`tests/perf/budgets.spec.ts`:** the opening day on every tier (B05).
- **`tests/perf/crowd.spec.ts`:** 300 zombies zoomed out on every tier, every budget (B05).
- **`tests/perf/scenes.spec.ts` (new):** a Big Night at home and a Harbor City night on every tier: draws, triangles, sim time and heap. These were the over-budget scenes.
- They run in CI on every pull request. A change that pushes a scene over its tier's budget fails the build.

## Open
- **Real frame rates on your devices:** the B55 device-lab list (iPhone exploring at 60 fps, the worst horde at 30 or better, battery saver at 30). `?debug=1` shows the frame rate; `?bench=1` runs the benchmark.
- **Garbage collection:** a longer allocation profile of a night, to find what allocates per frame.
- **The next big draw saving,** if a later batch needs headroom: merging map tiles' batches across tiles (each tile's batches are drawn apart), or fewer shadow casters on Mobile.
