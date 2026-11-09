# ADR 0022: The night director

- **Status:** Accepted (B19, 2026-11-09)

## Context
B19 gives nights a shape (BUILD_PLAN §6, GAME_PLAN §2 and §7, mockup 14):
- a sawtooth difficulty curve
- a dusk forecast
- 2–3 waves a night
- a Big Night every 7th night
- ring the bell
- breach costs
- a next-wave card

The test needed shows the director's output for nights 1–30 stays within bands. It's done when the forecast matches what spawns.

## Decision
1. **The director lives in `sim/director`** (replacing `sim/base/night.ts`).
   - `plan.ts` is pure: `planNight(content, nightId, inputs)` → waves of `{zombie, count, point}`, a health multiplier and a Big Night flag.
   - `index.ts` runs it on the clock. It plans tonight **at dusk**, and that plan is both the forecast and exactly what spawns: same inputs, same night, with no randomness in the plan.
2. **Night 1 stays hand-made** (`nights/first-night.json`): two gentle waves (22 zombies, no Brute; it had one, which made the first night harder than the next few). From night 2 the director builds the night.
3. **Budget on a sawtooth** (`balance/director.json`): a trend of 30 threat points that grows ×1.12 per night, capped at 240.
   - Each 7-night tooth starts at 70% of the trend and climbs to 100% by its Big Night.
   - The Big Night spends ×1.5, then the next night drops back.
   - GAME_PLAN's "HP grows about 1.1–1.15× per night" is read as the **horde's** total strength: it grows ×1.12 through the budget. Each zombie's own health grows only ×1.02 per night (capped at ×1.6), because ×1.12 per zombie would mean walkers with 26× the health by night 30.
4. **Inputs** (GAME_PLAN §7):
   - **Defense rating** adds up to +30%: +4% per 100 rating, so a strong base draws a bigger horde.
   - **The day's noise** adds up to +25%: every second Rook was louder than 7 m since dawn counts.
   - **The weakest wall:** 60% of the walkers come from the spawn point in its direction from home.
   - **The gate:** Brutes and the boss come from the point toward it.
   - Runners spread over the other points (flanking).
   - Map modifiers join when maps get rules (B31).
5. **Buying the horde:** the roster gives each kind a first night, a budget share and a cost.
   - Walkers 60%, cost 1, from night 1. Runners 25%, cost 2, from night 2. Brutes 15%, cost 8, from night 3.
   - Specials are rounded and walkers take what's left.
   - Waves grow through the night (weights 1 : 2 : 3).
   - Nights have 2 waves, then 3 from night 5 and on every Big Night.
   - A wave over 80 zombies sheds walkers first (performance).
   - Timeouts split the night evenly after the gaps (40 s) and a 15 s margin.
6. **Big Nights:** every 7th night. The **horde boss** (a new zombie: Brute-built, 900 HP, smashes gates) leads the last wave. Its blueprint drop comes with blueprints in B20.
7. **The bell:** in a gap, H (or the card's button) brings the next wave now.
   - The director counts the rings (`night/bell`). The +20% XP is paid when XP arrives (B20).
   - `?debug=1` adds `clearWave()` so tests can reach a gap.
8. **A breach costs twice** (GAME_PLAN §2):
   - Stations within 16 m of a broken wall or gate lose 40% of their HP. At 0 they stop working until repaired (crafting queues pause).
   - The dawn bonus drops 15% per breach.
   - At dawn `night/dawn` reports the night, kills, breaches, bells and the bonus. The feed shows it, and B20's dawn report will use it.
   - Stations broken by zombies say "wrecked" rather than "Wall breached".
9. **UI:**
   - The **wave card** (mockup 14) under the top-right buttons shows tonight's forecast at dusk (kinds, counts, where they come from; Big Nights say the boss leads), then the next wave with its countdown and **Ring the bell** during gaps.
   - Phones get one line: counts and the bell.
   - The clock card names the night ("Night 7 · 20:02") with a Big Night tag on desktop. Build mode shows tonight in its side panel.
   - **`?day=7`** starts on any day, so any night can be played (Big Nights included).

## Consequences
- The curve is untuned. G2 (B21, playing 3–4 cycles) is where its numbers get set; they all live in `balance/director.json`.
- The siege simulation for when Rook is away (BUILD_PLAN §5.9) comes with outposts (B38).
- After the cap (around night 20) the curve stops growing: later difficulty comes from new zombie types (B45) and map rules.
