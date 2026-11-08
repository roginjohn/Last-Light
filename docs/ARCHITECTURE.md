# Architecture (living document)

> How the code fits together **today**. The target design is in [BUILD_PLAN.md §3–§5](BUILD_PLAN.md). This file is updated whenever the structure changes.

## Current state (after B02)
```
src/
├─ main.ts               entry: build label, capability check, tier choice, starts Game, loads debug overlay on demand
├─ features.ts           list of feature modules (each id = its feature flag)
├─ app/
│  ├─ game.ts            composes sim + renderer + input + screens + features; runs the loop
│  ├─ featureModule.ts   FeatureModule interface (install, optional onInput)
│  └─ screens.ts         ScreenStack (game, pause…); screens can pause the sim
├─ core/                 (depends on nothing else in src)
│  ├─ fixedStep.ts       FixedStepClock: 20 Hz ticks + render alpha, capped catch-up
│  ├─ rng.ts             seeded Rng (sfc32) with fork()
│  ├─ events.ts          typed EventBus + GameEventMap (augmented by features)
│  ├─ commands.ts        CommandQueue + GameCommandMap (augmented by features)
│  ├─ flags.ts           FeatureFlags with URL overrides
│  ├─ math.ts            lerp, lerpAngle, damp
│  ├─ time.ts            clampDelta
│  └─ buildInfo.ts       build label
├─ platform/
│  ├─ capabilities.ts    WebGL 2 + IndexedDB check
│  ├─ device.ts          device hints (cores, memory, mobile, GPU string)
│  └─ input.ts           InputState: actions, bindings, held/pressed edges, move axis; keyboard wiring
├─ sim/                  (never imports three/ui/audio/render)
│  ├─ simulation.ts      Simulation: bitECS world, per-sim component stores, ordered systems, step()
│  ├─ components.ts      core stores: Transform (+prev for interpolation), Velocity, Visual
│  └─ sandbox/           B02 test probe (wander / WASD) — replaced by Rook in B06
├─ render/
│  ├─ renderer.ts        WebGLRenderer per quality preset
│  ├─ quality.ts         Low/Medium/High presets + chooseTier()
│  ├─ stage.ts           test stage (ground, path, pines, sun, fog) + disposeScene
│  ├─ followCamera.ts    fixed-angle smoothed camera + screen→world move mapping
│  ├─ bridge.ts          RenderBridge: entity → visual, interpolated transforms
│  └─ features/sandbox.ts probe visual
├─ ui/pauseScreen.ts     minimal pause overlay (Preact UI arrives in B11)
└─ dev/debugOverlay.ts   fps, frame/sim ms, draws, triangles, entities, tier, seed (?debug=1, F3)
```

## How a frame runs
1. `Timer` measures the frame. `clampDelta` guards against stalls and hidden tabs.
2. If the top screen doesn't pause the sim: input → `FrameInput` (world-space move) → each feature's `onInput` pushes **commands**.
3. `FixedStepClock.advance(dt)` → run 0..5 `sim.step()` (20 Hz). Each step saves the previous transforms, drains commands, and runs the systems in order.
4. `RenderBridge.sync(alpha)` interpolates visuals between the previous and current tick.
5. The camera follows the focus entity. Render. Input edges are cleared. Stats are updated.

## How to add a feature
1. `src/sim/<feature>/index.ts`: `register<Feature>(sim)` creates its component stores and adds systems. Commands and events are declared by augmenting `GameCommandMap` / `GameEventMap`.
2. `src/render/features/<feature>.ts`: visual factories.
3. Add a `FeatureModule` entry in `src/features.ts` (id = flag). Add tests next to the code and a scenario in `tests/scenarios/`.

## Layer rules (enforced by dependency-cruiser)
`core` ← everything. `sim` never imports Three.js, UI, audio or render. `ui` never imports Three.js or sim internals. `dev/` is only loaded by `main.ts`. No circular imports. Non-null `!` is allowed only in ECS code (ADR 0003). Full table: BUILD_PLAN.md §4.3, and `.dependency-cruiser.cjs`.

## URL options (for testing)
`?debug=1` overlay (F3 toggles) · `?quality=low|medium|high` · `?seed=123` · `?flags=-sandbox`

## Build and run
| Command | What it does |
|---|---|
| `npm run dev` | Dev server at http://localhost:5173 (debug overlay on) |
| `npm run build` / `npm run preview` | Production build into `dist/` / serve it at :4173 |
| `npm run verify` | Everything CI runs |
| `npm run maint` | The after-every-batch maintenance checks (BUILD_PLAN.md §8.2) |

## Deployment
- **Cloudflare Pages** (https://last-light-35i.pages.dev) builds `main` → production and every PR → its own preview. The build command is `npm run build` with output `dist`. The Node version comes from `.nvmrc`/`.node-version`.
- `public/_headers` sets caching: hashed assets are immutable, and HTML always revalidates.
- CI also uploads `dist/` as a downloadable artifact.
