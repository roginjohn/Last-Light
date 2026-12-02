# ADR 0046: The wandering trader (B41)

- **Status:** Accepted (B41, 2026-12-02).

## Context
B41 (BUILD_PLAN §6, GAME_PLAN §16) adds Mack, a trader to sell surplus to:
- his schedule;
- stock tables;
- trust 1–5;
- a trade screen (mockup 19);
- a radio announcement.

Tests: he never sells walls or relay parts; his prices come from balance data. Done when trading carries Rook through shortages.

## Decision
1. **The schedule** is seeded and never stored.
   - The first visit is on day `first` (3). Each next one is `every` (3–4) days later, from `Rng(seed|trader|day)`.
   - He goes to one of Rook's claimed outposts (chosen by a seeded pick on the day), or to his base before there's one, so the trader is reachable from the start. The cart stands beside the outpost's camp (or the house).
   - He stays all that day, through dusk and night, and moves on at first light.
2. **The radio** hears him through a hook (`trader/hook.ts`), like the campaign (ADR 0044): "Trader at Route 9 outpost", the day before ("Tomorrow") and on the day ("Today"). Like the rescue frequency, the message is extra and takes none of the morning's message slots.
3. **Offers** (`balance/trader.json`): 16 barter offers. Each is what Rook gives, what he gets, the trust needed, a weight, and an optional "rare" tag.
   - **Each visit's stock:** 5 offers, by weight, no repeats. Four are offers Rook's trust already opens, and one he can't take yet (a taste of what trust brings) while any remain.
   - **Limits:** each offer can be taken twice a visit.
   - **No currency:** there's barter only. Goods come from the backpack and go into it; if it's full, they land at Rook's feet.
4. **Trust 1–5** comes from trades made (3, 8, 15 and 25 for levels 2–5). Each level above 1 asks 8% less of what Rook gives (rounded up), and opens the offers marked for it.
5. **Never walls or relay parts:** the content check refuses any offer that gets Rook something a wall or gate is built from, or anything a relay mast's repair takes. That rules out planks, nails, scrap metal, stone, machine parts, electronics, wire and batteries.
   - GAME_PLAN lists batteries among his stock, but a mast needs one, so the "never relay parts" rule wins. He sells the **batteries blueprint** (trust 3) instead.
   - The test asserts both directions: no offer breaks the rule, and the check catches one that would.
6. **On screen:**
   - Mack and his cart (a wooden cart under a green canopy) stand at the site while he's there.
   - "E · Trade with Mack" at the cart opens the menu's **Trader** tab, which exists only at the cart.
   - Each offer row shows the give and get icons and its button: Trade, Need N, Trust N or Sold.
   - The feed tells of his arrival, his leaving, trades, trust and refusals.
   - Everything loads after startup. The save part (`trader`: trades and the visit's stock left) waits for it.

## Consequences
- A reliable source of medicine, food, water, seeds, tools and the odd rare part or blueprint, paid for with surplus. Trading carries Rook through shortages.
- **Tuning:** `balance/trader.json` (schedule, stock, times, trust thresholds and discount, every offer).
- **Not built yet:**
  - **A map pin and fast travel from the radio card** (mockup 19's button). The radio names the place; the map's fast travel already goes to outposts.
  - **Ammo:** there are no guns yet.
  - **Mack's portrait render on the trade screen.**
  - **Mack as a target for zombies**, or travelling between sites in the world.
