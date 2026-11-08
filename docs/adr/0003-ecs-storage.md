# ADR 0003: ECS storage and typed-array indexing

- **Status:** Accepted (2026-11-08, B02)
- **Context:** bitECS 0.4 lets components be any object. Hot data (positions, velocities) must be fast and allocation-free. We also need several simulations in one process: tests, and later the siege-sim worker.
- **Decision:**
  - Components are **structure-of-arrays** typed arrays sized to `MAX_ENTITIES` (16,384), created **per `Simulation`** (`createCoreComponents()` / feature stores created in `register…()`).
  - Systems receive the stores through the simulation (`sim.c`) or closures, never module globals.
  - With `noUncheckedIndexedAccess`, typed-array reads type as `number | undefined` even though ids are always in range. Non-null assertions (`!`) are allowed **only** in `src/sim/**`, `src/render/bridge.ts` and `tests/scenarios/**` (ESLint override).
- **Consequences:** fast, cache-friendly loops, and independent simulations (covered by a test). The ~1 MB of typed arrays per simulation is acceptable. `MAX_ENTITIES` can be raised in one place if budgets allow.
