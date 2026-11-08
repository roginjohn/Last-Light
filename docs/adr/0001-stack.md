# ADR 0001: Technology stack

- **Status:** Accepted (2026-11-08, with plan approval)
- **Context:** A large, single-player, browser-first open-world game built in many small batches by an AI developer, with review gates.
- **Decision:**
  - TypeScript (strict), Vite, Three.js r186 (`WebGLRenderer`)
  - bitECS for the simulation (from B02), Preact + signals for UI (B11)
  - Howler for audio (B29), idb for saves (B21), valibot for content schemas (B04), three-mesh-bvh for raycasts
  - Vitest and Playwright for tests; ESLint, Prettier, dependency-cruiser, knip and size-limit for quality
  - GitHub Actions for CI; **Cloudflare Pages** for hosting
- **Why:** see BUILD_PLAN.md §2 (each choice and its alternatives).
- **Consequences:** a full physics engine isn't used (Rapier is the documented fallback for vehicles and boats only). No backend until post-launch. Libraries are added only in the batch that first needs them, so knip stays clean.
