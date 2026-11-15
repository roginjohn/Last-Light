# Last Light · Audit of completed batches (B01–B24, M1–M2)

**Date:** 2026-11-15 · **HEAD:** `12579cd` (main, after B24)
**Method:** code review of every shipped system, cross-feature interaction checks run against the live code, plus the measured numbers we already have (test suites, size limits, draw/triangle counts). At HEAD: 399 unit/scenario tests and the full browser suite green; startup JS 238.6/240 kB; all JS 276/280 kB; tile worker 51.5/60 kB.

**Priorities used below:**
- **P0** — do before B25; blocks or endangers the next batch.
- **P1** — real bugs or gameplay wrongness in shipped features; cheap to fix, fix soon.
- **P2** — quality, tuning and test-coverage improvements; batch them into review passes.
- **P3** — hygiene; do opportunistically when touching the file anyway.

---

## Confirmed bugs (found by this audit)

1. **Trap and barbed-wire kills give no XP, no drops, and no gore burst — P1.**
   `combat.hurt()` (used by spike strips and barbed wire, B23) kills by calling `die()` directly and never emits `combat/hit`. Progression's kill handler (`progression/index.ts:113`) requires `h.killed && h.attacker === player.eid`, and the zombie's drop roll lives in that same handler. So a zombie finished by a trap vanishes without XP, without its loot pouch, and without the death feedback other kills get (the crowd death animation still plays, via `Dead`).
   *Recommendation:* emit a `combat/death { target, cause }` event from `die()`. Progression rolls **drops for every death** (the economy shouldn't care who landed the blow) and decides XP by cause — I'd suggest full XP for `player`, half for `trap` (you built and paid for the trap; B19's dawn bonus already rewards clean nights). CombatFx can play a small burst on trap deaths. ~30 lines, one scenario test.

2. **Scout on Guard posts in the middle of a breach — P1.**
   `base.weakest()` counts a breached wall as 0 HP, which is right for the director and the HUD, but Scout's guard post is "1.6 m inside the weakest wall" (`sim/scout/brain.ts`), so the moment a wall breaks, the weakest wall *is* the hole and Scout walks into the gap where the horde pours in, gets chewed to the limp threshold, and goes home. It self-resolves (he never dies) but it's exactly the "annoying" behaviour B24's done-when forbids.
   *Recommendation:* guard should post at the weakest **standing** wall (skip `active === 0`), falling back to home when everything's breached. 5 lines plus a test case in `scout.test.ts`.

3. **The build-label e2e test fails once per batch by design — P1 (process).**
   `CURRENT_BATCH` lives in `src/main.ts` and is duplicated as a string in `tests/e2e/boot.spec.ts:37`. Every batch bump has produced one failed 30-minute single-core run (B22, B23, B24) before the test string was updated.
   *Recommendation:* move `CURRENT_BATCH` into `src/core/buildInfo.ts` (side-effect-free, already imported by tests elsewhere) and import it in the test. Removes a guaranteed failure from every future batch.

---

## Batch-by-batch

### B01 · Scaffold and CI
**State:** healthy. The gate set (typecheck, lint, prettier, file size, depcruise, knip, content, unit, build, size-limit, e2e×3 projects) has caught real bugs in almost every batch.
- **P0 — CI runtime margin.** The full suite now takes 26–34 min against the 35-min job timeout set in B19. One slow runner cancels a green run. Raise to 45 min now; shard the e2e job (desktop / mobile) when it crosses ~40.
- **P1 — build-label constant** (bug #3 above).
- **P2 — zero out lint warnings.** `verify` passes on warnings; there are standing complexity/`max-lines` warnings (notably `ai/brain.ts` over 400 lines even after the B24 extraction, and `content/validate.ts` at the complexity ceiling). They mask new ones. One cleanup pass, then consider `--max-warnings 0`.

### B02 · Engine core (sim loop, ECS, RNG, flags)
**State:** healthy; determinism test green since B02 and still meaningful (saves round-trip equality depends on it). No findings. The fixed-step driver, hit-stop and battery-saver pacer have survived five systems being added without changes — leave alone.

### B03 · Look and procedural assets
**State:** healthy. `bakeStatic` grew a `coarse` mode (B23) cleanly; the mockup-16 goldens still pass.
- **P3 — two material snap steps live in `staticBatch.ts`** (`ROUGH`/`METAL`) with no content-side mirror; if an artist-facing tier is added later, lift them to balance. Not now.

### B04 · Content layer
**State:** healthy and pulling its weight — the schema/cross-reference checks caught real content errors in B22 (blocked door) and B23.
- **P2 — validator sprawl.** `validate.ts` + `validateCrafting.ts` + `validateWorld.ts` + fixture now interlock with manual plumbing (every new balance file touches 3 files + the fixture). Before B25 adds radio content, extract a tiny "register a collection/balance section" helper so a new content type is one registration, not four edits.

### B05 · Instanced crowds
**State:** healthy. The hero-handover and baked animation texture have needed no changes since B07.
- **P2 — watch the High-tier worst case.** 433 k/500 k triangles and 240/250 draws at full zoom with the crowd. B22/B23 both had to claw headroom back. Any new night visual must be instanced or batched; budget checks should stay in every batch's exit (they are — keep it).

### B06 · Player controller and collision
**State:** healthy. One intended-but-worth-stating behaviour: Rook (and Scout) are unaffected by barbed wire and spike strips — traps are zombie-only per GAME_PLAN. Fine; just make sure the trap descriptions keep saying so (they do).

### B07 · Animation
**State:** healthy for Rook and zombies.
- **P2 — two animation systems now exist:** the clip/Animator pipeline (Rook, zombies) and Scout's sine-wave `DogPoser` (B24). The dog system is ~100 lines and fine, but B24's plan said "quadruped rig and clips" and B38+ survivors will need *something* — decide then whether survivors use the humanoid pipeline (yes, they should) and keep DogPoser dog-only. Document that in ADR 0027 so nobody grows it.

### B08 · Combat
**State:** healthy pipeline (armor → type → crit → stagger → death), good feedback tiers.
- **P1 — `die()` emits nothing** (bug #1). This is the root cause of the trap-kill gap and will bite again for every future indirect damage source (fire trenches B23+, vehicles B35). Fix at the combat layer, not per-caller.
- **P3 — `hurt()` bypasses armor.** For survival damage that's right; for traps it means spike damage ignores Brute armor (35 flat). Arguably a feature (traps counter Brutes, GAME_PLAN table says exactly that) — keep, but note it in ADR 0026.

### B09 · Zombie AI
**State:** strong — BT + utility + flow fields handled lure (B24), gates (B23) and light (B15/B23) without structural change.
- **P2 — `brain.ts` length.** Over the 400-line warning again. The decide/senses block or the swing logic can move out next time the file is touched.
- **P3 — daytime wanderers drain traps.** Street wanderers near the base (east spawns wander around 44,0) can trip a spike strip at noon, one use at a time, so night arrives with it half-spent. The feed does announce each spend and rearming is cheap, so this is arguably simulation honesty — but if G2 feedback says traps feel leaky, gate trap triggers on `dusk|night` or make wanderers avoid trap cells.

### B10 + B17 · Base, walls, building
**State:** solid; maze safety, tiers, refunds and the 1 m grid have held up under stations, power pieces and traps without rule changes — the `kind`-driven structure model (B23) retrofitted cleanly.
- **P2 — interact arbitration is priority-ordered, not distance-ordered.** E resolves repair → refuel → rearm → loot by fixed priority (`base.claimed`/`claim`). Stand between a damaged wall and the generator and you cannot pour fuel until the wall is fully repaired. Mid-fight that's the wrong pick. Change `claimed()` to prefer the *nearest* eligible target (each claim already knows its distance). Small, feel-level win.
- **P3 — `refundOf` floors to 0** for 1-count costs at 50% (no current structure hits it; the tripwire's 2-wire cost returns 1). Add a content check that every cost line refunds ≥1 or is deliberate.

### B11 · HUD and settings
**State:** healthy; theming, parental lock, keyboard nav all stable.
- **P2 — `theme.css` is a ~1,300-line monolith** that B23 and B24 both appended to. The per-feature pattern exists (`build.css`, `crafting.css`, `progress.css`); move the B23 chips and B24 Scout blocks into feature files next UI batch. Pure hygiene, zero behaviour change.

### B12 · Day/night clock
**State:** healthy. `jumpTo` has become the backbone of testing. No findings.

### B13 · Inventory
**State:** healthy. The known gaps (no Drop-to-ground action, loot-all only) are already on the PROGRESS known-issues list and correctly deferred to G2 feedback. Nothing new.

### B14 · Scavenging
**State:** healthy, and the B22 tile-delta rework left the module cleaner than it started.
- **P2 — Scout's Fetch conjures loot** (B24): it rolls the `scout-fetch` table without touching the site he runs to — the site keeps its full contents, so Fetch is free extra materials every 90 s next to any site, forever. Either have Fetch consume one item from the site's actual roll (honest, slightly more code) or accept it as a bond-flavoured trickle and halve the table's yields. Decide via G2; flag it in the playtest questions.

### B15 · Noise, light, stealth
**State:** healthy; the `Perception` + ground-field composition (B23) was the right shape — power and traps plugged in without touching the AI.
- **P2 — slow sources stack multiplicatively:** flashlight beam (0.6) × floodlight (0.6) = 0.36, and barbed wire (0.45) on lit ground = 0.27. Probably delightful, possibly degenerate on a Big Night choke. Consider clamping combined slow at ~0.35, or leave until G2 numbers come in — but write the stacking rule into ADR 0026 either way (it's currently implicit in `combine()`).
- **P3 —** lured zombies are "suspicious" (awareness 1), so no silent takedowns on them from behind. Reasonable; mention in ADR 0027 as intended.

### B16 · Survival
**State:** healthy; graded consequences and infection behave per ADR 0019. No findings.

### B18 · Crafting
**State:** healthy; atomic transactions, offline station queues and Track all verified by tests. One content nit, **P3:** the tech tree is three nodes + Electrics — thin but intentionally so until B30-era content; no action.

### B19 · Night director
**State:** strong; forecast = spawns is a great invariant and the tests pin nights 1–30.
- **Verified, no action:** the running generator's noise does *not* inflate the horde budget — the director only accumulates loudness during day/dusk, and the generator runs at night/dawn. The GAME_PLAN's "powered zones attract Tides" is therefore *not yet implemented* beyond in-the-moment hearing; that's future (B38/zone) work, but note it so nobody believes it's live.
- **P2 —** wave spawn points are still the four hand-placed base points from B10 content; on the 3× map they're all within 16 m of home. Fine until B31 (full town) — add a reminder in BUILD_PLAN's B31 line that spawn points must be re-sited per-POI.

### B20 · Progression
**State:** healthy; modifiers wiring covers 16 stats and the perks all do real things.
- **P1 —** inherits bug #1 (trap kills). Note the dawn's *defense* XP already counts armed traps and ready lights via `rating()` — so after the fix, don't double-reward too hard; half XP per trap kill keeps the dawn bonus meaningful.
- **P2 —** XP curve untuned (already a known issue, G2-gated). No new findings.

### B21 · Save/load
**State:** robust — atomic writes, backup fallback, migrations, two fixtures, and the additive-parts rule has absorbed power, traps and Scout with zero migrations.
- **P2 — the round-trip equality test's `played()` world doesn't register power, traps or Scout,** so cross-module save determinism for the three newest systems rests on their own smaller tests. Extract the duplicated `game()` harness (now cloned across `save.test.ts`, `power.test.ts`, `scout.test.ts`) into `tests/support/sim.ts` and make `played()` build *everything*. That's the test that catches "saved twice, differs" bugs.
- **P3 —** `power`'s fuel/charge maps and `traps`' uses map keep entries for demolished pieces forever (ids are stable by design), so saves carry a few dead rows. Harmless; prune on save if it ever matters.

### B22 · Tiles and streaming
**State:** healthy; worker builds, transfer, dispose and the validators all carry their weight, and the no-leak test is exactly the right regression net.
- **P2 — Low tier has 2 k triangles of headroom** (98 k/100 k at the crowd worst case). B31's full town will add props. Either claim headroom now (Low grass 0 is already set; next lever is Low crowd mesh LOD) or accept that B31 starts with a budget fight. Flag it in B31's plan line.
- **P3 —** `world.inline` (main-thread fallback builds) is asserted 0 in e2e — good; also surface it in the benchmark overlay so a real device with broken workers is visible at G0.

### B23 · Power, traps, Brute
**State:** good; the load budget, automatic cables and the gate-seeking Brute all verified by scenario tests, and "losing the generator matters" is a pinned number (27.8 s vs 19.3 s).
- **P1 —** trap kills (bug #1) — this batch's trap payoff is understated until fixed.
- **P2 —** interact arbitration (see B10/B17).
- **P3 —** `power.version()` bumps when the *lit set* changes, and the renderer rebuilds cables on any version change — so cables rebuild at every nightfall/dawn and brown-out flicker. It's cheap and invisible; split the version counters only if profiling ever shows it.
- **P3 —** `traps`' `bitAt` map (`"trap:eid"` keys) is never pruned; recycled eids could in principle inherit a sub-3 s cooldown stamp. Negligible; clear per-trap on rearm when touching the file.

### B24 · Scout
**State:** good first cut; the never-dies state machine, lure AI integration and gate steering are all tested, and the size-budget save (lazy chunks that share only three.js) was handled correctly.
- **P1 —** guard-at-breach (bug #2).
- **P2 — phones can't see Scout's state at all** unless the command menu is open (the card is desktop-only by CSS). When he's limping or hungry you get one feed line and then silence. Add a small status chip (reuse the B23 `ll-base-chips` row: "Scout 🦴 limping") on phones.
- **P2 — top-bar crowding is untested at the smallest size.** *Done in the mobile pass (ADR 0029): the audit runs with Scout's button at every size, and the clock card no longer runs under the buttons.* With the dog button the top bar is now five 44 px buttons plus the clock; the mobile audits cover menus and the Scout menu but not the top bar at 712×327 (iPhone 13 mini). Add one audit line to `menus.spec.ts` with `scoutJoin()` active.
- **P3 —** Scout ignores barbed-wire slow and floodlight fields entirely (steering never consults `Perception`) — fine and arguably canine, but note in ADR 0027.
- **P3 —** `steer.ts` recomputes the wall ring every tick; cache until `base/changed`. Micro.

### M1 + M2 · Mobile
**State:** healthy; the audit-every-screen approach keeps paying off (it caught the B24 pointer-events bug immediately).
- **P2 —** the two gaps above (Scout chip, top-bar audit).
- **P2 —** real-device performance is still unmeasured (G0 open) — six batches of visuals have shipped since the mobile tier was tuned. Worth nudging: the G0 bench run is 10 minutes of your time and would retire the biggest unknown on the phone side.

---

## Cross-cutting priorities

**P0 — bundle headroom, before B25 (the single most important item).** *Done 2026-11-15 (ADR 0028): honest startup 241.7 → 229.4 kB, 10.6 kB of headroom (short of 15; the next levers are in the ADR).* The CI-timeout P0 was done with the P1 fixes.
Startup 238.6/240 kB, all-JS 276/280 kB. B25 (radio events: content, sim module, UI) will not fit. Do the B30 split early: the proven-safe pattern is feature render modules as lazy chunks that import only `three` and types (scout/power did it; candidates with real weight: `render/features/base+build+stealth`, `sim/director` content, the crowd bake). Budget target: ≥15 kB startup headroom before B25 starts. Pair it with the deferred decision: if the split can't buy enough, the fallback is your call to raise the budgets.

**P1 batch (one small PR, ~a day):** combat `death` event + trap drops/XP · Scout guards standing walls · build-label constant · CI timeout 45 min. All four are small, test-covered, and remove known wrongness.

**P2 batch (fold into the next review pass or alongside B25):** nearest-target interact arbitration · shared scenario-test harness + full round-trip world · Fetch loot sourcing decision (G2 question) · phone Scout chip + top-bar audit case · theme.css split · lint-warning zero pass · validator registration helper · slow-stacking rule documented/clamped.

**P3 (opportunistic):** listed per batch above; none urgent.

**What I did *not* find:** no memory leaks (streaming's 50-cycle net is green), no save-corruption paths (atomic write + backup verified), no determinism breaks, no dead code beyond what knip already enforces, and no security-relevant issues (no network I/O beyond static hosting, no eval-style sinks; the one `new Function` lives in test code only).

**Standing user-gated items, unchanged by this audit:** G2 playtest (now also covers traps/Scout questions), iPhone checklists on PRs #28–#30, G1 fight-feel, G0 bench, Cloudflare decisions, and the four untuned curves (director, XP, costs, survival) that wait on G2 numbers by design.
