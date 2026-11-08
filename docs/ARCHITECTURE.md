# Architecture (living document)

> How the code fits together **today**. The target design is in [BUILD_PLAN.md §3–§5](BUILD_PLAN.md). This file is updated whenever the structure changes.

## Current state (after B01)
```
src/
├─ main.ts               entry: shows the build label, checks browser capabilities, starts the scene
├─ vite-env.d.ts         build-time constants (__APP_VERSION__, __APP_COMMIT__, __APP_BUILT_AT__)
├─ core/                 time.ts (clampDelta), buildInfo.ts (build label)
├─ platform/             capabilities.ts (WebGL 2 + IndexedDB check)
└─ render/               helloScene.ts (B01 placeholder scene, replaced in B02/B03)
```

## Layer rules (enforced by dependency-cruiser)
`core` ← everything. `sim` never imports Three.js, UI, audio or render. `ui` never imports Three.js or sim internals. `dev/` is never imported by game code. Circular imports are forbidden. The full table is in BUILD_PLAN.md §4.3, and the config is `.dependency-cruiser.cjs`.

## Build and run
| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 |
| `npm run build` / `npm run preview` | Production build into `dist/` / serve it at :4173 |
| `npm run verify` | Everything CI runs: types, lint, format, file size, dependency rules, knip, unit tests, build, size budget, e2e |
| `npm run maint` | The after-every-batch maintenance checks (BUILD_PLAN.md §8.2) |

## Deployment
- **Cloudflare Pages** (https://last-light-35i.pages.dev) builds `main` → production and every PR → its own preview. The build command is `npm run build` with output `dist`. The Node version comes from `.nvmrc`/`.node-version`.
- `public/_headers` sets caching: hashed assets are immutable, and HTML always revalidates so testers get the newest build.
- CI also uploads `dist/` as a downloadable artifact.
