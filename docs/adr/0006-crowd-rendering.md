# ADR 0006: Crowd rendering with baked rigid-part skinning

- **Status:** Accepted (B05, 2026-11-08)

## Context
BUILD_PLAN.md §5.3 calls for 300+ animated zombies by baking clips into an animation texture and drawing each archetype as one instanced draw call. The hero character build is about 2,000 triangles, so 300 of them (plus a shadow pass) would break every tier's triangle budget (§7.4).

## Decision
1. **Crowd level of detail:** `character(…, { lod: 'crowd' })` uses plain boxes and skips the face details and neck. It has the same silhouette and joints in about 190 triangles. Heroes keep the rounded build.
2. **Knee joints** were added to the rig (11 joints, `JOINT_NAMES`). At rest they don't rotate, so hero renders are pixel-identical (the B03 golden still passes).
3. **Clips are TypeScript data** (`assets/clips`): joint offsets on the rest pose at shared normalised key times, validated by `validateClip` (finite values, increasing keys, loops that close).
4. **Bake at load, not at build time.** `bakeClips` samples every clip at 30 fps into a small float texture: a 3×4 joint matrix as three RGBA texels per joint per frame, 33 × 165 texels for the three zombie clips. Building and baking all three archetypes took about 12 ms in a Node test on the development machine; phones will be slower, which the G0 benchmark will show. Baking at load means no binary file to ship or keep in sync, and the bake can never go stale. So there's no `tools/bake` yet; it can come back if bakes become expensive.
5. **Shader:** the standard lit material patched in `onBeforeCompile` (same lighting, fog and tone mapping as the world), plus a matching depth material for shadows. Per-instance attributes: animation (first row, frame count, phase, rate) and a shirt tint. Frames are blended linearly.
6. **CPU per-instance frustum culling:** every frame the batch packs only the instances inside the view (sphere test, 2 m radius) into the GPU buffers. Off-screen zombies cost nothing on the GPU.
7. **Bridge:** `registerInstanced(kind, visual, params)` sits alongside pooled object visuals. Several zombie types can share one archetype batch.
8. The ADR 0003 exception for `!` on in-range typed-array reads now also covers `src/render/crowd/**`.

## Consequences
- 300 zombies are 3 draw calls (6 with shadows). Worst case (camera zoomed fully out, about 250 on screen): Low 44 draws / 92k triangles, Medium 88 / 189k, High 181 / 463k. Budgets: 80 / 100k, 150 / 250k, 250 / 500k. High is the tightest; G0 confirms these placeholders.
- Crowd zombies are all on one clip at their own phase and speed. Per-state clips (chase, attack, death) and hero CPU posing for the nearest ones arrive in B07.
- Animation time follows simulation time, so it pauses with the game and is deterministic per tick.
