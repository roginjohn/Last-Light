# ADR 0065: Release 1.0 (B60)

- **Status:** Accepted (B60, 2026-12-06).

## Context
B60 (BUILD_PLAN §6) asks for:
- the production build;
- Cloudflare Pages production (optionally a custom domain);
- a store or landing page;
- credits and licences;
- trailer captures;
- the `v1.0.0` tag.

It's tested by a smoke test on the live URL, and done at G6, your sign-off. GAME_PLAN §21 lists what 1.0 means: every 1.0 feature Done, release notes that list the P2 bugs, player controls documented, credits and licences for every third-party asset, and the CHANGELOG.

Three open decisions fed the release (GAME_PLAN §1.3). You decided them at the start of B60:
- **O4, names:** keep Scout, Mack and Jess.
- **O5, platform and business model:** free, web only. A landing page on the site and a store-page draft; no new accounts.
- **O6, music:** the CC0 tracks are the 1.0 music.

You also chose to keep the pages.dev address (no custom domain, no Cloudflare changes), and to push the `v1.0.0` tag only after your G6 sign-off.

What we had:
- every production build already deploys from `main` to Cloudflare Pages;
- CREDITS.md listed the libraries and the sound packs;
- there were no credits or licence notices in the game itself, and CREDITS missed Preact and Preact Signals, which ship to players.

## Decision
1. **Version 1.0.0.** `package.json` is 1.0.0, and the build label reads it ("Last Light · B60 · v1.0.0 · <commit> · <date>"). `CURRENT_BATCH` is B60.
2. **Licences ship with the game.**
   - A build plugin (`tools/build/licensesPlugin.ts`) writes `THIRD_PARTY_LICENSES.txt` into every build: each package in `dependencies` (the code that ships) with its version, licence and the full licence text from `node_modules`.
   - The build fails if a dependency isn't installed or ships no licence file, so a new library can't ship unlicensed.
   - Unit tests cover the text and the failures.
3. **Credits in the game.**
   - Pause → Help ends with Credits: the version, the libraries with their licences, every sound and music author, and links to the licences file and the about page.
   - The strings live in `ui/strings/enCredits.ts`. A unit test checks the authors match CREDITS.md's generated audio table and every runtime dependency is named, so the two can't drift apart.
   - CREDITS.md now lists Preact and Signals, says the music is final, and says the Outfit font is for mockups only (the UI falls back to the system font; nothing is bundled).
4. **The landing page is static, at `/about/`.**
   - A hand-written page in `public/about/` (no build step, no JS): what it is, features, six screenshots, controls for keyboard, gamepad and touch, requirements, credits. Its link-preview tags use the night screenshot. The game page has a description and the same preview tags.
   - **The offline app leaves it alone.** The service worker doesn't precache `about/` (`swPlugin` SKIP), and its router returns null for paths under `about/`, so a navigation there always goes to the network instead of falling back to the game's `index.html`.
   - The unused-assets check treats HTML pages in `public/` as entry points and counts their relative links.
   - A store-page draft (`docs/STORE_PAGE.md`) holds the same copy for a store or portal later (Steam stays P11).
5. **Screenshots and trailer clips come from a script.** `npm run capture` (`tools/release/capture.mjs`) serves the build, plays six scripted scenes on test pages (`?seed=`, no saves touched) with the debug hooks, hides the debug overlay and build label, and writes 1600 × 900 JPEGs to `public/about/shots/`. With `--clips <dir>` it also records each scene as WebM. Clips aren't kept in the repo (about 30 MB, and the headless renderer's frame rate is low): they're raw material for a trailer.
6. **A smoke test of the live URL.** `npm run smoke:live` (`tools/release/smoke.mjs`) opens the deployed game in a fresh browser as a new player would: the content warning, Start, the HUD. It checks the build label shows this version (and the commit, with `--sha`), that the about page, a screenshot, the licences, the manifest and the service worker are served with the right types, and that the page threw nothing. It exits non-zero on any failure.
7. **The release notes** (`docs/RELEASE_NOTES.md`): what's in 1.0, the controls for all three inputs, accessibility, requirements, the P2 known issues, credits. The CHANGELOG's history becomes `[1.0.0] - 2026-12-06`.
8. **Fixed on the way:** in build mode on wide screens the materials strip ran under the head panel and covered Done (found in the screenshots). The strip now wraps between the side panels; phones are unchanged.
9. **The tag waits for G6.** `v1.0.0` is tagged on `main`'s merge commit once you sign off, and I ask before pushing it.

## Consequences
- Players can see who made the libraries and sounds they're using, and every licence travels with every copy of the build.
- A new runtime dependency fails the build until it ships a licence file, and fails the credits test until it's named in the game.
- The landing page and screenshots are served by the same deploy as the game, with no new accounts or services.
- Refreshing the pictures after a change is one command, and checking a deploy is another.
- Store pages, a custom domain and a desktop build remain open for later (O5's "web only" doesn't close P11).
