# Progress log

> Read this first at the start of every session. Newest batch at the top.

## Current state
- **Milestone:** M0 · Foundations
- **Last completed batch:** B01 · Repository scaffold and CI
- **Next batch:** **B02 · Engine core** (BUILD_PLAN.md §6)
- **Live build:** https://last-light-35i.pages.dev (Cloudflare Pages, production = `main`, verified 2026-11-08)
- **Waiting on you:** nothing. Say "go" for B02
- **Forecast:** 60 batches to 1.0. Re-forecast at the end of M0

## Known issues
- `npm audit` reports 10 **moderate** advisories, all in **dev-only** tooling (ESLint's `minimatch`/`@eslint/config-array`). Nothing ships to players. The CI gate audits production dependencies at high severity, which is clean. Re-check when ESLint publishes fixes.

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
