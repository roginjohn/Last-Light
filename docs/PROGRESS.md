# Progress log

> Read this first at the start of every session. Newest batch at the top.

## Current state
- **Milestone:** M0 · Foundations
- **Last completed batch:** B02 · Engine core
- **Next batch:** **B03 · Look, camera and asset builders** (BUILD_PLAN.md §6)
- **Live build:** https://last-light-35i.pages.dev (Cloudflare Pages, production = `main`, verified 2026-11-08)
- **Waiting on you:** nothing. Say "go" for B03. Optional: try https://last-light-35i.pages.dev/?debug=1 and move the orange probe with WASD
- **Forecast:** 60 batches to 1.0. Re-forecast at the end of M0

## Known issues
- Sandbox speeds (4 m/s controlled, 1.5 m/s wander) are hard-coded in `src/sim/sandbox`. It's a throwaway test feature; balance data moves to `content/` from B04.
- `npm audit` reports 10 **moderate** advisories, all in **dev-only** tooling (ESLint's `minimatch`/`@eslint/config-array`). Nothing ships to players. The CI gate audits production dependencies at high severity, which is clean. Re-check when ESLint publishes fixes.

---

## B02 · Engine core (2026-11-08)
**Done**
- **Fixed 20 Hz simulation** with render interpolation (`FixedStepClock`, capped catch-up after stalls) on `setAnimationLoop` + `Timer`.
- **Simulation** on bitECS 0.4: per-simulation component stores (Transform with previous-tick copy, Velocity, Visual), ordered systems, deterministic stepping, command queue drained per tick (ADR 0003).
- **Core:** seeded `Rng` (sfc32 + fork), typed `EventBus`, typed `CommandQueue` (features augment the maps), `FeatureFlags` with `?flags=` overrides, math helpers.
- **Feature registry:** `FeatureModule` (install + onInput) and `src/features.ts`. The first module, `sandbox`, has a probe that wanders or moves with WASD/arrows.
- **Input actions** (bindings as data, held vs. pressed edges, normalized diagonals, release on blur/hidden).
- **Screen stack** with a pause screen (Esc/P, auto-pause when the tab is hidden; the clock resets on resume, so there's no time jump).
- **Quality tiers:** Low/Medium/High presets, auto-detected from device hints (software GPU → Low), `?quality=` override.
- **Render bridge** (entity → visual, interpolated position and yaw), test stage, fixed-angle smoothed follow camera.
- **Debug overlay** (dev-only chunk, `?debug=1`, F3): fps, frame ms, sim ms/tick, tick, draws, triangles, entities, focus position, tier, seed, features.

**Verified**
- 48 unit and scenario tests:
  - same seed + commands → identical world after 600 ticks; different seeds diverge
  - two simulations don't share data
  - interpolation is smooth and monotonic at 30/60/144 Hz
  - a 30 s stall runs at most 5 ticks
- 3 e2e tests: boot + real pixels; overlay; **pause freezes the tick count and resume restarts it**; **holding D moves the probe screen-right > 2.5 m**; `?flags=-sandbox` removes the feature.
- Sim cost about 0.03 ms/tick. Bundle 118 kB brotli (budget 220 kB). `verify` and `maint` are clean.

**Decisions:** ADR 0003 (ECS storage, per-sim stores, `!` only in ECS code).

---

## B01 · Repository scaffold and CI (2026-11-08)
**Done**
- Vite 8 + TypeScript 5.9 (strict) + Three.js r186 project at the repo root.
- Tooling: ESLint 10 + typescript-eslint, Prettier, Vitest 5, Playwright 1.63, dependency-cruiser (layer rules from BUILD_PLAN §4.3), knip, size-limit, a file-size check (400 warn / 600 fail), an unused-assets check, and the ledger tool.
- `npm run verify` and `npm run maint`. CI workflow (`.github/workflows/ci.yml`) runs all checks and the e2e test, and uploads the build as an artifact.
- Cloudflare Pages ready: `npm run build` → `dist`, `.nvmrc` (Node 22), `public/_headers`.
- "Hello, Last Light" scene: lit, shadowed, tone-mapped, `setAnimationLoop` + `Timer` with clamped delta, WebGL 2 / IndexedDB check, in-game build label (version · commit · date).
- Moved the mockup renderer to `tools/mockups/` (images stay in `docs/mockups/png/`). Verified it still renders.
- Docs: ARCHITECTURE, FEATURES (live ledger), PROGRESS, CHANGELOG, CREDITS, ADR 0001–0002, PR and issue templates.

**Verified**
- Unit tests 8/8, e2e 1/1 (boots, renders real pixels, no console errors).
- Bundle 108.5 kB brotli (budget 220 kB).
- **A dependency-rule violation fails CI:** a temporary `src/sim/bad.ts` importing `three` was caught by `sim-is-pure`, then deleted.

**Decisions:** ADR 0001 (stack), ADR 0002 (TypeScript 5.9 and Playwright 1.63 pins).
