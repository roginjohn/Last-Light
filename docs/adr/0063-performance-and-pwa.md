# ADR 0063: Performance and PWA (B58)

- **Status:** Accepted (B58, 2026-12-05).

## Context
B58 (BUILD_PLAN §6) asks for:
- a full perf pass on all tiers;
- adaptive resolution tuning;
- PWA offline;
- save migration fixtures for every version;
- a browser matrix.

It should deliver a perf report, tested by all budgets, an offline e2e and migration tests. It's done when budgets pass in CI and on your devices.

What we already had:
- per-tier budgets (`PERF_BUDGETS`), checked in CI for the opening day and the 300-zombie crowd;
- the dynamic-resolution governor on phones (ADR 0029);
- the offline-ready app: a service worker that keeps the build after one visit (ADR 0060), with a desktop offline e2e;
- saves at version 2 with a migration chain (ADR 0024) and one hand-made fixture per version;
- Playwright on Chromium (desktop and Android) and WebKit (iPhone).

Nobody had measured the heavy scenes (a Big Night, a relit late game, Harbor City at night) on every tier. No real save from an old build had been loaded into a new one. Desktop Safari and Firefox had never run the game.

## Decision
1. **Save fixtures from every shipped build** (`tests/fixtures/saves/builds/`).
   - `tools/saves/capture-fixtures.mjs` checks out each build that went live, builds it and plays a short scripted game: Scout, the farm, fishing, the garage and a ready vehicle, survivors, the arsenal, the grid, a mast, the journal. It feature-detects each debug hook, so older builds do what they can. Then it skips through a night to a new day, makes the game save as it does when the tab is hidden, and keeps the stored save.
   - 38 Pinewood saves (B21 to B57; B31 and B32 shipped inside B33's merge) and 6 Harbor City saves (B52 to B57), about 470 KB.
   - **Headless test:** every fixture migrates to the current version with a valid envelope for a world that exists, and there is one for every shipped build.
   - **Browser test:** every fixture is checked against the running game by `__lastLight.saveCheck` (`dev/saveCheck.ts`), as loading would do: migrated, the envelope, every slice against the part that reads it, and no slice that nothing reads. Two negative checks prove the check can fail. The B21 and B57 saves are also planted in IndexedDB and continued.
   - After each release, the new build's save is captured and added; the completeness test fails until it is.
2. **The perf pass** ([`docs/PERFORMANCE.md`](../PERFORMANCE.md)).
   - `tools/perf/measure.mjs` measures seven scenes on every tier: `--profile` adds the hottest functions through the build's source maps, and `--breakdown` (`__lastLight.drawBreakdown`) shows which objects the draws go to.
   - Four night scenes were over their draw-call budget on Mobile and High. The causes were objects made of many meshes, each drawn again in every shadow pass, and effects faded to opacity 0 that still drew.
   - **Fixes:**
     - Mack and the survivors are skinned like Rook (`skinRig`);
     - the grid's props, the yard-light poles and the dropped backpack are baked (`bakeStatic`);
     - faded-out weapon sprites and the flashlight beam are hidden.
   - A shipped build no longer reads back every new shader's logs (`checkShaderErrors` only on the dev server), which had turned each compile into a stall.
   - **The rule:** an animated figure goes through `skinRig`, static props through `bakeStatic`, and an effect at opacity 0 is hidden, not just transparent.
3. **Adaptive resolution, tuned** (`render/quality.ts`).
   - Desktops at Medium and High now follow the frame pace too.
   - Each tier has a floor (`minScale`): 0.6 on phones, 0.75 on desktops.
   - A software renderer never scales.
4. **Budgets in CI for the heavy scenes** (`tests/perf/scenes.spec.ts`): a Big Night at home and a Harbor City night on every tier, for draws, triangles, sim time and heap, beside the opening day and the crowd. The budgets are unchanged.
5. **The offline app, finished.**
   - **Updates:** the page checks for a new version every hour (`watchForUpdate`). When a new service worker takes over a page that already had one, the Save page says "A new version of Last Light is ready" with **Restart to update**, which saves first. It isn't offered while saving would be unsafe.
   - **Storage:** the game asks the browser to keep its storage (`navigator.storage.persist()`). The Save page says whether it did, or that the browser may clear saves and to export now and then or add the game to the home screen.
   - **A phone offline test** (`tests/mobile/offline.spec.ts`): after one visit, an Android phone starts and plays offline. Playwright's WebKit can't reload offline through a service worker, so the iPhone stays on the device list.
6. **The browser matrix** (`tests/browsers/smoke.spec.ts`).
   - A short game on every desktop engine: boot, check WebGL 2, move, build a wall, level up, save by hand, reload and carry on with the level and the wall, then fight.
   - It runs on Chromium and desktop WebKit (the new `webkit` project). Firefox (`firefox` project) runs in CI only, because its browser isn't installed here.
   - CI installs all three engines. The full suite stays on Chromium, and the phone suite on Android Chromium and iPhone WebKit.

## Consequences
- **Every scene is within its tier's draw, triangle, sim and heap budget**, and CI keeps the worst ones there.
- **No save from any shipped build fails to load.** A change that breaks an old save fails CI with the build's name.
- **Budget:** the save check and the draw breakdown are dev chunks. Startup gains the update watch, the storage note and the strings, a few hundred bytes.
- **CI gets longer:** eight more perf scenes, the save fixtures, two more engines for the smoke game, and WebKit and Firefox to install. The job's limit is 120 minutes (B57).
- **Not done here:**
  - real frame rates on your devices, which stay with the B55 device-lab list (and B58's "Try" list in PROGRESS);
  - Firefox verified locally: CI runs it first;
  - an iPhone offline test: by hand on the device;
  - garbage collection: the profiles show collections in some samples, but not steady churn; a longer allocation profile is for later.
