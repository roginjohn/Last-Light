# ADR 0067: A newer build's save loads here and saves back whole (rollback safety and the 1.1 baseline, B62)

- **Status:** Accepted (B62 · Safety net, 2026-12-07).

## Context
Version 1.1 arrives as twenty batches (B62–B81). Each one merges and deploys on its own, and the later systems (B72–B80) merge switched off. A batch that goes wrong must be able to go back without hurting anyone's game, and then come forward again once it's fixed. Rolling back is only safe if the older build can read a save the newer build wrote.

**The save format already handled part of this.** `SAVE_VERSION` stays at 2 through 1.1. Every system writes its own slice under its own key. A slice nobody registers is held until its module loads (`loadParts`), and `checkParts` refuses a save that a registered system can't read. That leaves four ways a rollback could lose things. B62 tested each one by writing a save the way a newer build would:

| What the newer build wrote | What the older build did (to B61) |
|---|---|
| A **base piece** it doesn't know (a well) | `kindOf` threw on the unknown structure, so the save didn't load. Dropping the piece instead would have shifted every later piece's id, and ids are positions that other systems use as keys. |
| A **lazy system's slice** whose shape changed | The late module silently started fresh, and the next save left the slice out. |
| **Tech, blueprints, perks, queued crafts** it doesn't know | Filtered out on load, so gone at the next save. |
| **Items** it doesn't know: backpack, outpost stashes, loot sites, the supply crate | The backpack kept them. The others filtered them out, so gone at the next save. |

## Decision
**Rule: what this build doesn't know, it keeps and writes back unchanged, and play never sees it.**

1. **Unknown base pieces become inert placeholders** (`sim/base`). The placeholder takes the piece's id but doesn't exist, block anything, collide or defend. Every later piece keeps its id. The save writes the original record back. If a newer build put an unknown tier over one of the starting walls, this build keeps its own wall there, so the fence has no hole, and still saves the newer record.
2. **A slice a late module can't read is kept and reported, never dropped** (`sim/persist`). The module starts fresh. `saveParts` writes the original slice back until the next load. `keptSlices(sim)` lists what was kept and why. The `save/sliceKept` event puts one line in the feed: "Part of this save is from a newer version…".
3. **Unknown ids are kept apart and appended on save:**
   - crafting: tech, blueprints, and queued jobs (per station)
   - progression: perks, which give no modifiers here
   - outposts: unknown outposts with their stashes
   - scavenge: unknown items in loot sites, per site
   - radio: unknown items in the supply crate (they go when the crate goes)
4. **Unknown items in the backpack and outpost stashes stay in their slots.** The inventory shows them by id and never uses them.
5. **The test is `tests/scenarios/downgrade.test.ts`.** A save with an unknown piece, item, tech, perk, blueprint, loot item and slice must load, play and save back equal, over two round trips. `tests/scenarios/outposts.test.ts` does the same for outposts.

**The baseline.** `docs/BASELINE.md` records what B61 shipped, as the ±5% reference for every 1.1 batch:
- **Campaign:** the 100-seed campaign on all three presets. These numbers are also in `tests/baseline/campaign.json`, and the tuning test fails if a number drifts more than 5%.
- **Performance:** draw calls, triangles and frame time on each tier.
- **Size:** each size budget.
- **Goldens:** unchanged.

Save fixtures from B60 and B61, on both maps, join the set (B21–B61).

**Previews.** Each new system is a feature module that's off by default. `?features=+name` turns it on for testing. It's the same list as `?flags=`.

**CI** (roadmap decision 31): runs on pull requests only, plus by hand (`workflow_dispatch`). There's no second run on the merge to `main`.

## Consequences
- A bad batch can be reverted after players used what it added. Their saves still have it when the fix ships.
- Holding unknown data costs nothing for saves without it: empty lists and an empty map.
- New systems in 1.1 must follow the same rule for ids they filter on load. The checklist in `docs/BASELINE.md` says so.
- **Limit:** a newer build's *changed meaning* for a known id (for example, a known item with new fields) is still read with this build's schema. Fields this build doesn't know are dropped. 1.1 batches add new ids and slices rather than change old ones.
