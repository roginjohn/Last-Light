# ADR 0028: The startup bundle, measured honestly

- **Status:** Accepted (audit P0, 2026-11-15)

## Context
The B24 audit (`docs/audit-b24.md`, P0) found startup JS at 238.8 of 240 kB, with B25 about to add more. It asked for at least 15 kB of headroom before B25.

Measuring the bundle turned up a bigger problem: **the budget wasn't counting all of startup**.
- The check counted `index-*.js` and `three.core-*.js` by name.
- The bundler (Rolldown, since Vite 8) moves code that the game shares with a lazy chunk into **shared chunks** that load before play, such as `time-*.js` on main.
- So main's real startup was **241.7 kB, over budget**. Each new lazy chunk made it worse and hid more.

## Decision
1. **Startup JS is what `index.html` loads** (`.size-limit.mjs`): the entry script and every chunk it modulepreloads, read from the built `dist/index.html`. A shared chunk can't hide from the budget any more. The limits are unchanged (240 kB startup, 280 kB all JS, 60 kB tile worker).
2. **Everything loaded before play goes in one chunk** (`vite.config.ts`: a `codeSplitting` group for Rolldown's `$initial` modules). Left alone, Rolldown cut the startup code into five or six small chunks, and small chunks compress worse. One chunk saved about 4 kB. Lazy chunks (menus, views, Scout's model, the power visuals, High-tier post) still load on demand and import what they share from it.
3. **Content is validated when the game is bundled, not in the browser** (`tools/build/contentPlugin.ts`):
   - The plugin reads `src/content/<folder>/<name>.json`, runs the same validation as `npm run content`, and serves the result as `virtual:content`: plain JSON with the schema defaults filled in.
   - A bad file fails the build, the dev server and the tests, with every issue listed.
   - At startup the game only builds the registries (`content/assemble.ts`). The schemas, the cross-reference checks and their messages never load.
   - `EQUIP_SLOTS` moved to `content/slots.ts`, so importing it no longer pulls in every schema.
   - valibot still ships, since the save format and each module's save parts use it (ADR 0024).
4. **Menu-only strings load with the menus** (`ui/strings/enMenus.ts`): pause, touch settings, help, settings, the parental lock, the content warning and saves.

## Results
| | Before (main) | After |
| --- | --- | --- |
| Startup JS (honest) | 241.7 kB (reported as 238.8) | **229.4 kB** |
| All JS without the worker | 276.2 kB | 265.9 kB |
| Tile worker | 51.5 kB | 51.5 kB |

That's 12.3 kB off real startup, which leaves **10.6 kB of headroom**: short of the audit's 15 kB.

## What we tried and dropped
- **Lazy-loading the tile builder** (it runs on the main thread only if the worker fails): it made startup bigger before the single chunk, and changed nothing after it.
- **Aliasing bitecs to its unminified build** so unused parts tree-shake: 0.17 kB, not worth the config.

## Consequences
- **What's left at startup is needed at startup:**
  - three.js is about 428 kB minified (its prebuilt files barely tree-shake).
  - The sim modules have to register before the first tick.
  - Content data is 8.3 kB brotli.
  - The HUD and preact.
- **The next levers, for B30 or when the budget gets tight again:**
  - item, structure and tech descriptions (about 1.5 kB brotli) could load with the menus that show them. **Applied in B27** (ADR 0032): `virtual:content-text`, read through `content/text.ts`;
  - touch controls could load only on touch devices, but that would need a second startup budget for phones, since phones still load them before play.
- New screens and late-game visuals should be lazy chunks by default (ADR 0019). They should take values from the main bundle by injection (the B24 pattern), though with one startup chunk a shared import no longer adds a hidden chunk.
