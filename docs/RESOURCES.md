# Last Light: Resources, Tools and Connectors

> **Status: ✅ APPROVED (2026-11-08).** Hosting decided: **Cloudflare Pages** (§4.1). Every "Available" below was **checked from this development environment on 2026-11-08**. Anything not verified is marked as such. Nothing is assumed.
> Companion to [GAME_PLAN.md](GAME_PLAN.md) and [BUILD_PLAN.md](BUILD_PLAN.md).

**Status key:**
- ✅ **Available:** verified working here.
- 🟡 **Needs setup:** reachable, but needs an account, a setting or your action.
- ⛔ **Blocked here:** not reachable from this environment.
- ➖ **Not needed for 1.0:** optional or post-launch.

---

## 1. Development tools
| Tool | Purpose | Supports | Status | Alternative |
|---|---|---|---|---|
| Node.js 22.23 + npm 10.9 | Runtime, package manager, scripts | Everything | ✅ Installed here | — |
| Git 2.43 | Version control | Everything | ✅ Installed, push to the repo works | — |
| TypeScript (strict) | Language | All code | ✅ On npm (version pinned at B01) | — |
| Vite | Dev server, bundler, workers, code-splitting | Build, maps | ✅ npm (8.x) | webpack |
| Three.js r186 | 3D engine | Rendering, everything visual | ✅ npm (0.186 used by the mockups; 0.187 also available) | — |
| bitECS 0.4 | Simulation data layer | All game systems | ✅ npm | miniplex |
| Preact + signals | UI | HUD, menus | ✅ npm (11.x) | React |
| Howler.js | Audio playback | Audio | ✅ npm (2.2.4) | Raw Web Audio |
| idb | IndexedDB wrapper | Saves | ✅ npm (8.x) | localForage |
| valibot | Data schemas | Content, saves | ✅ npm (not yet version-checked; done at B04) | zod |
| Comlink | Worker RPC | Pathfinding, tile builder, siege sim | ✅ npm (checked at B02) | postMessage |
| three-mesh-bvh | Fast raycasts | Line of sight, placement, camera | ✅ npm | Plain three.js raycaster |
| Rapier (`@dimforge/rapier3d-compat` 0.21) | Physics **fallback** for vehicles and boats | Driving, boating (only if the feel gates fail) | ✅ npm, ➖ unused unless needed | — |
| @gltf-transform/cli 4.5 | glTF optimize and validate | Any external models | ✅ npm | Blender export settings |
| Vitest 5 · Playwright 1.65 | Unit, simulation, e2e, visual and perf tests | QA | ✅ npm; Playwright 1.63 + Chromium preinstalled here (CI installs its own browsers) | Jest |
| ESLint 10, Prettier, dependency-cruiser, knip, size-limit | Code quality and repo hygiene | Maintenance after every batch | ✅ npm | — |
| ffmpeg | Audio conversion (wav → ogg/m4a), loudness checks | Audio pipeline | ✅ Installed here | — |
| Blender | 3D modeling | Optional external models | ⛔ Not installed here, ➖ not needed (assets are procedural in code, per mockup 16) | Procedural builders (chosen) |
| Mockup renderer (`tools/mockups`) | Concept renders, visual targets | Art direction, PR screenshots | ✅ In the repo | — |

## 2. Agent skills and knowledge
| Resource | Purpose | Status | Note |
|---|---|---|---|
| awesome-gamedev-agent-skills (Apache-2.0) | Three.js, game-feel, AI, performance and save patterns used in this plan | ✅ Reachable (cloned and studied earlier) | **Optional:** copy the relevant `SKILL.md` files into `.claude/skills/` so every coding session loads them. **Needs your OK** (it adds files to the repo) |
| Three.js docs and examples | API reference | ✅ Reachable via npm package and examples | — |

## 3. Asset sources
The chosen look (mockup 16) is **built procedurally in code**: characters, buildings, props, vehicles, boats and crops. So 1.0 needs **almost no external 3D or texture assets.** External sources mainly cover **audio**.

| Source | License | Purpose | Supports | Status | Alternative |
|---|---|---|---|---|---|
| **Procedural builders** (our code) | Ours | All 3D models + animation clips | Characters, world, vehicles, boats, crops | ✅ Proven in the mockup kit | — |
| Outfit font | SIL OFL | UI typography | HUD, menus | ✅ In the repo | Inter |
| Poly Haven | CC0 | Textures and HDRI | Optional detail textures (mockup 34 used them) | ✅ Reachable | ambientCG |
| ambientCG | CC0 | Textures | Optional | ✅ Reachable | Poly Haven |
| Quaternius | CC0 | Low-poly model packs | Optional props if ever needed (style must match) | ✅ Reachable | Our builders |
| Mixamo | Adobe free-use terms | Character animations | ➖ Not needed (segmented procedural animation); needs an Adobe account | 🟡 Reachable, needs login | Our clip data |
| **Kenney** (audio, UI sounds) | CC0 | SFX: UI, impacts, footsteps | Audio (B29) | ⛔ **Blocked here (HTTP 403)** | **You download the packs and add them to the repo**, or OpenGameArt |
| **Freesound** | Mixed; filter for CC0 | SFX: ambience, zombies, weather | Audio | ⛔ **Blocked here (403)**, and it needs an account and API key | You download, or OpenGameArt |
| **Sonniss GDC bundles** | Royalty-free (their license) | High-quality SFX library | Audio | ⛔ **Blocked here (403)** | You download |
| OpenGameArt | Mixed; we use CC0 only | SFX and music | Audio | ✅ Reachable (each asset's license checked and recorded) | — |
| Procedural SFX (Web Audio synthesis) | Ours | UI blips, simple tones | Audio placeholders | ✅ Possible | — |
| **Music** | CC0, CC-BY (credit) or commissioned | Adaptive music stems | Audio (B29) | 🟡 **Decision O6** | CC0 placeholder stems until decided |

**Rule:** every third-party file gets an entry in `docs/CREDITS.md` (source URL, author, license, date). Files without a clear license are never committed.

## 4. Hosting, builds, databases and backends
| Service | Purpose | Supports | Status | Alternative |
|---|---|---|---|---|
| **GitHub repository** `roginjohn/Last-Light` | Code, PRs, history | Everything | ✅ Access verified. **Private** repo. `main` has only the initial commit. All planning is on branch `claude/magical-gauss-1w4l7q` | — |
| **GitHub Actions** | CI checks, builds, deploys | QA, maintenance | 🟡 Available, **no workflows yet** (created in B01). Private repos use the plan's included Actions minutes (please check your plan's allowance) | — |
| **GitHub Pages** | Playable link per batch | Gates, reviews | ⛔ **Not enabled** (verified: `has_pages: false`). On a free plan, Pages requires a **public** repo | See options below |
| **Cloudflare Pages** (chosen) | Hosting the latest build + a preview per PR | Gates, reviews, 1.0 release | 🟡 Docs verified (private repos supported; free plan: 500 builds/month, 20,000 files). **Needs your account + GitHub connection** (§4.1). The dashboard isn't reachable from here (403), so you do the setup | Netlify; GitHub Pages (public repo) |
| **Actions build artifacts** (zip) | Downloadable build to run locally | Reviews | ✅ Works without setup (from B01) | Hosting |
| itch.io | Public release page, web embed, butler CI uploads | 1.0 release (B60) | 🟡 Reachable, needs your account + API key (secret) | Own site |
| Browser IndexedDB | Local saves | Save/load | ✅ Built into browsers. **No server database needed for 1.0** | — |
| Backend (e.g. Cloudflare Workers + D1, Supabase, Firebase) | Leaderboards (P02), cloud saves (P08) | Post-launch | ➖ Not needed for 1.0. Account and cost decided later | — |
| Game server (e.g. Colyseus on Fly.io or similar) | Co-op (P06) | Post-launch | ➖ Not needed for 1.0 | — |
| Steamworks | Desktop release (P11) | Post-launch | ➖ Only if O5 = Steam | — |

**Hosting options for playable builds (decision O2):**

| Option | What you do | Cost | Notes |
|---|---|---|---|
| **A. Make the repo public + enable Pages** | Settings → General → visibility; Settings → Pages → Source: GitHub Actions | Free | Simplest. The code becomes publicly visible |
| **B. GitHub Pro (or Team) + Pages on the private repo** | Upgrade plan, then enable Pages | Paid | Code stays private. Note: on paid plans the published site itself is still public unless you're on Enterprise |
| **C. Cloudflare Pages or Netlify** | Create an account, connect the repo, give me the project name | Free tier | Code stays private. Builds deploy from Actions or their GitHub app |
| **D. Artifacts only** | Nothing | Free | You download a zip and run it locally (I'll add a one-click `serve` script). Fine until G0, less convenient for phone testing |

**Decision: C (Cloudflare Pages).**

### 4.1 Cloudflare Pages setup (you, once, about 5 minutes, **after B01 is merged**)
Connecting before B01 would only produce failed builds, because there's no app to build yet.
1. Create a free Cloudflare account at dash.cloudflare.com (or log in).
2. Go to **Workers & Pages → Create → Pages → Connect to Git**, authorize the **Cloudflare GitHub app**, and give it access to **`roginjohn/Last-Light`** only.
3. Settings:
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Environment variable:** `NODE_VERSION = 22`
4. **Save and Deploy.** Then send me the project URL (e.g. `last-light.pages.dev`).
5. Optional: under **Settings → Builds → Branch control**, keep preview builds on for pull requests (the default). Each batch PR then gets its own test link.

Notes:
- **The `pages.dev` site is public** to anyone with the link, even though the code stays private. To restrict it to you, add **Cloudflare Access** (Zero Trust, free for small teams) on the project. That's optional.
- **No API tokens or secrets are needed** with the Git integration. Cloudflare builds directly from GitHub.
- **Fallback:** if you'd rather deploy from GitHub Actions instead (deploy only after CI passes), that needs a Cloudflare API token and account ID added as **GitHub repository secrets** by you. I never handle the token itself.

## 5. Connectors available in this session (verified)
| Connector | Purpose in this project | Status |
|---|---|---|
| GitHub MCP tools | PRs, CI status and logs, branches, reviews | ✅ Working (listed branches and workflows) |
| `claude-code-remote` tools | Scheduling follow-ups, watching PR activity | ✅ Available, used only when you ask |
| Claude artifacts / Docs | Optional shareable pages for reviews | ✅ Available, optional |
| Image generation | Concept art | ⛔ Not available in this session. Concept renders are made with Three.js instead |

## 6. What I still need from you
| # | Item | Why | Needed before |
|---|---|---|---|
| 1 | ✅ Approved (2026-11-08) | — | — |
| 2 | ✅ Plan merged into `main` | — | — |
| 3 | ✅ Hosting: **Cloudflare Pages.** Remaining: you connect the repo (§4.1) after B01 merges | Playable links for gates | Right after B01 |
| 4 | ✅ Claude merges each batch PR once all checks pass | — | — |
| 5 | Optional: **branch protection on `main`** (require CI to pass) | Keeps `main` stable | B01 |
| 6 | Optional: allow me to **create GitHub Issues and labels** for bugs and backlog | Tracking | B01 |
| 7 | Optional: **add the agent skills** to `.claude/skills/` | Consistent patterns each session | B01 |
| 8 | **Island confirmation (O1)** | World layout | B31 |
| 9 | **Test devices (O3):** which laptop or phone you'll test on | Sets the Low tier | G0 (after B05) |
| 10 | **Audio:** download Kenney audio packs (CC0) and/or Sonniss, or approve OpenGameArt CC0 picks; **music decision (O6)** | Sound | B29 |
| 11 | **Names (O4):** Scout, Mack, Jess, or your own | Text and content | B24 / B41 |
| 12 | **Platforms and business model (O5)** | Release batch, store pages | B60 (and P11) |
| 13 | **Release accounts** (itch.io and/or a host) when we get there | Publishing | B60 |
| 14 | **Your playtime at each gate** (G0–G6), about 15–30 minutes each | Fun and feel can only be judged by you | Each gate |
