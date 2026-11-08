## Batch
<!-- e.g. B02 · Engine core -->

## Goal
<!-- One sentence: what this batch delivers (from BUILD_PLAN.md §6). -->

## Changes
-

## How to test
- Cloudflare preview: <!-- link, added automatically by the Cloudflare check -->
- Locally: `npm ci && npm run dev`

## Screenshots

## Definition of Done (BUILD_PLAN.md §8.1)
- [ ] Goal and "done when" met; feature behind its flag (from B02)
- [ ] `npm run verify` passes (CI green)
- [ ] New systems have unit tests; gameplay rules have a scenario test
- [ ] Earlier features still work (regression suite green)
- [ ] Playable preview works

## Maintenance checklist (BUILD_PLAN.md §8.2)
- [ ] `npm run maint` clean (unused code/deps/assets, dependency rules, file size, audit, size)
- [ ] Structure matches §4; no duplicated logic; no temp code or stray logs
- [ ] Balance values in `content/`, not hard-coded
- [ ] New dependencies justified in an ADR and recorded in CREDITS if third-party assets
- [ ] Docs updated: PROGRESS, FEATURES (+ `npm run ledger`), CHANGELOG, ARCHITECTURE/ADR if needed
