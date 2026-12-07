# The 1.1 baseline (B62)

This is what the game measured as B61 shipped it: commit `2ff7928`, live since 6 December 2026. Every 1.1 batch (B63–B81) is checked against it. The roadmap's rule is ±5%:
- A batch may change a number on purpose, and says so in its notes.
- Otherwise every number stays within 5% of the value here.

The decisions behind this file are in [ADR 0067](adr/0067-rollback-safety-and-baseline.md).

| What | Where the numbers live | What checks them |
|---|---|---|
| The 100-seed campaign | `tests/baseline/campaign.json` | `src/sim/tuning/tuning.test.ts`: fails beyond ±5% |
| Draw calls, triangles, frame and sim time per tier | `tests/baseline/perf.json` | `node tools/perf/measure.mjs` by hand; the budgets in `tests/perf/*` on every PR |
| Bundle and asset sizes | below | `npm run size` |
| Goldens | `tests/visual/__screenshots__/` | the visual specs; B62 changed none |
| Saves | `tests/fixtures/saves/builds/` (B21–B61, both maps) | `tests/scenarios/saveFixtures.test.ts`, `tests/e2e/saveFixtures.spec.ts` |

## The campaign (100 seeds per preset)
These are the Campaign settings with each preset's horde and loot, the same as the [balance report](BALANCE.md) from B57. B58–B61 didn't move any of them.

| | Easy | Normal | Hard |
|---|---|---|---|
| Clean wins (rescued, never down) | 91% | 43% | 18% |
| Rescued at all | 100% | 100% | 100% |
| Median rescue night | 12 | 13 | 14 |
| Nights 1–6 held | 69.3% | 59.7% | 52.3% |
| Nights 7–13 held | 30.7% | 20.9% | 13.0% |
| Big Nights breached | 100% | 100% | 100% |
| Final Night: Rook down | 7% | 55% | 75% |
| Downs per campaign | 0.09 | 0.57 | 0.95 |

**How it's checked.** The harness is seeded, so the same build gives the same numbers every run. The tuning test fails when any number moves:
- more than 5% of its value, or
- more than 0.05 for a share.

The median rescue night may not move at all.

**Changing it on purpose.** A batch that changes the balance rewrites the file with `BASELINE=write npx vitest run src/sim/tuning` and says why in its notes. The preset bands in `src/sim/tuning/bands.ts` still apply on top.

## Performance (every tier)
These numbers come from `node tools/perf/measure.mjs`:
- against `npm run build && npm run preview`
- at a 640×360 viewport, in headless Chromium with a software GPU
- on 7 December 2026, in this repository's cloud container

Each cell is **draw calls · triangles · script time per frame** (the game's whole frame, sim included).

| Scene | Low | Mobile | Medium | High |
|---|---|---|---|---|
| home-day | 42 · 37k · 2.2 ms | 79 · 108k · 3.9 ms | 82 · 122k · 3.8 ms | 165 · 306k · 5.3 ms |
| far-view | 48 · 41k · 2.5 ms | 101 · 125k · 5.2 ms | 104 · 137k · 5.5 ms | 207 · 351k · 7.7 ms |
| big-night | 52 · 46k · 3.5 ms | 92 · 120k · 4.2 ms | 97 · 136k · 5.2 ms | 184 · 324k · 7.8 ms |
| late-night | 57 · 53k · 5.2 ms | 99 · 127k · 6.1 ms | 106 · 142k · 6.0 ms | 203 · 343k · 7.6 ms |
| harbor-day | 47 · 34k · 3.7 ms | 96 · 85k · 4.2 ms | 97 · 86k · 3.9 ms | 199 · 183k · 5.4 ms |
| harbor-night | 55 · 37k · 3.0 ms | 101 · 90k · 6.7 ms | 102 · 92k · 4.1 ms | 200 · 191k · 6.2 ms |
| crowd-300 | 38 · 90k · 2.8 ms | 73 · 174k · 4.4 ms | 76 · 232k · 5.1 ms | 152 · 450k · 6.6 ms |
| **Budget** | 80 · 100k | 120 · 250k | 150 · 250k | 250 · 500k |

- **The sim** takes 0.25–0.57 ms a tick. With 300 zombies it takes 0.84–1.03 ms. The budget is 3–4 ms.
- **The heap** is 40–65 MB.
- **No page errors** in any scene.
- **Headroom.** The tightest are the Low tier's triangles:
  - 300 zombies: 90k of 100k
  - a late night: 53k
  
  For draw calls:
  - Mobile far view and Harbor City at night: 101 of 120
  - High far view: 207 of 250
  
  The 1.1 batches that add to the scene (B66 night light, B67 streets, B71 models, B73–B76 homestead and horses) have to fit their tiers' budgets as well as the ±5%. They can thin by tier and distance; the roadmap's budget table says how.
- **B63:** a held model other than the crowbar draws on its own: +1 draw call and under 150 triangles while it's in Rook's hand, and the same again for the flashlight while it's on. The measured scenes hold the crowbar, which is still merged into his rig, so their numbers don't change. The per-tier budgets in `tests/perf/*` passed in the B63 e2e run.
- **Frame times are for comparison only.** The GPU here is software, and real frame rates come from devices (`?bench=1`). Draw calls and triangles don't depend on the machine. Frame and sim times vary by about 10% between runs on the same build, so a batch compares against a fresh run of this build on the same machine.
- **One run failed and was rerun.** The browser crashed once during the first run, at late-night on High, and the scenes after it didn't run. Those were measured again in a second and third run with the same settings. `tests/baseline/perf.json` holds all 28 results.

## Sizes (`npm run size`, brotli)
These are measured with B66 in. B66 adds 2.73 kB to startup over B65: the grade, the rim and material-look patches, the flashlight beam and the light's new fields. The atmosphere (mist, particles, shafts) is a 2.6 kB lazy chunk. B65 had added 0.44 kB (boot's hook that starts the opening, the camera director hook and the objective line), and B64 1.36 kB.

| Budget | Size | Limit | Headroom |
|---|---|---|---|
| Startup JS | 261.29 kB | 262 kB | 0.71 kB |
| All JS players can load | 517.09 kB | 520 kB | 2.91 kB |
| Largest lazy chunk | 8.78 kB | 12 kB | 3.22 kB |
| Dev tools | 13.92 kB | 14 kB | 0.08 kB |
| Tile worker | 63.18 kB | 72 kB | 8.82 kB |
| Service worker | 4.9 kB | 8 kB | 3.1 kB |
| Audio | 3.4 MB | 4 MB | 0.6 MB |

**Startup has 0.71 kB left; all JS has 2.9 kB; dev tools 0.08 kB.** B67 can't add to startup without a trim first, and the all-JS budget needs its decision (the approved raise, or a trim) before B67 or B68.

**A trap B66 found:** a shader module with module-level objects such as `new THREE.Color()` or `new WeakMap()` makes every module that imports it look side-effectful to the bundler. Imported by the kit, that pulled the map's prop builders (about 35 kB, 9 kB brotli) back into startup. Mark such objects `/* @__PURE__ */`, and run `npm run size` after touching anything the kit or the builders import.

## Goldens
There are 24 reference screenshots in `tests/visual/__screenshots__/`:
- four look-dev scenes (daytime, High), unchanged since B56
- the phone HUD, inventory and pause at two sizes each
- the rotate prompt at two sizes
- B66's lighting goldens: the look-dev street on Medium at midnight, Night 1 at 20:06, dawn and noon, each clear, in fog and in rain (`light-*.png`, `tests/visual/light.spec.ts`)

B62–B66 change none of the first twelve: B66's grade, rim and looks are exactly neutral on a clear day. The goldens' pages use `?seed=`, which turns the opening, tutorial and hints off. B63 adds a pose golden, `tests/baseline/held-grips.json`: the hand's position and turn for each grip, checked by `src/render/features/heldPose.test.ts` (`UPDATE_GOLDENS=1` rewrites it). A 1.1 batch that changes the look updates the goldens it changes in the same pull request, and says which in its notes.

## Saves
- **Fixtures:** one save from every build that went live since saving began, B21–B61. There's a Harbor City save for each build since B52. B60 and B61 were captured in B62 with `tools/saves/capture-fixtures.mjs`.
- **Tests:**
  - Every fixture must load and pass the checks.
  - The e2e test plays on from the oldest (B21) and the newest (B61).
  - `SAVE_VERSION` stays 2 through 1.1.
- **Rollback safety:** a save from a newer build loads in an older one and saves back without loss (`tests/scenarios/downgrade.test.ts`). Each new system follows the same rule:
  - Unknown base pieces become inert placeholders.
  - A slice a module can't read is kept and reported.
  - Unknown ids are kept apart and written back.

## Previews
Each new 1.1 system is a feature module, **off by default** until B81 turns them all on. To try one, add it to the page's address:
- `?features=+horses` turns a system on.
- `?features=+scout-defend,+well` turns several on.
- `?features=-zombies` turns one off.

`?features=` takes the same list as the older `?flags=`. Live batches (B63–B71) need no flag. The dark ones are:

| Batch | System | Flag (set when the batch merges) |
|---|---|---|
| B72 | Scout fights (Defend) | listed here when B72 merges |
| B73 | Spikes, the well | listed here when B73 merges |
| B74 | Watchtower | listed here when B74 merges |
| B75 | Wild horses | listed here when B75 merges |
| B76 | Riding, the stable | listed here when B76 merges |
| B77 | People at home | listed here when B77 merges |
| B78 | Finding survivors | listed here when B78 merges |
| B79 | One companion | listed here when B79 merges |
| B80 | The crew | listed here when B80 merges |

The flag names are set when each batch merges. The roadmap's milestone M4 ("Homestead in preview", B72–B74) is the first time three of them can be played together.

## CI (roadmap decision 31)
- **Pull requests only.** `.github/workflows/ci.yml` no longer runs on the push to `main`. Every change reaches `main` through a pull request that already ran it, so the second run only cost minutes.
- **By hand.** It can be started from the Actions tab (`workflow_dispatch`). On 1 January 2027, when the minutes reset, it runs once on `main` in all three browsers.
- **Locally, every batch:**
  - `npm run verify`, with the e2e suite on one worker and in a clean clone, before its pull request
  - for batches that change rendering, a check on an iPhone
