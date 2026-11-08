# ADR 0004: Static batching through vertex colors, and lazy post-processing

- **Status:** Accepted (B03, 2026-11-08)

## Context
The mockup-16 street is built from hundreds of small procedural meshes with many flat colors. Rendered as-is, the High tier drew 371 calls and 542k triangles, over the budget of 250 calls and 500k triangles (BUILD_PLAN.md §7.4). GTAO is part of the High look, but its code (about 10 kB gzip) isn't needed on Low or Medium.

## Decision
1. **`bakeStatic()`** bakes each mesh's material color into a vertex color attribute, then merges meshes that share every other surface property (roughness, metalness, emissive, side, flat shading, map, shadow flags). One draw per surface type instead of one per color. Instanced, transparent and multi-material meshes are kept as they are.
2. **Characters** are compacted per joint and material (`compactRig`), so animation (B07) can still move joints.
3. Grass uses open-ended cones and scales with the tier (`grassDensity` 0 / 0.45 / 1).
4. **Post-processing** (GTAO + OutputPass) is loaded with a dynamic import on High only.
5. `renderer.info.autoReset = false` and a manual reset each frame, so stats include every post pass.

## Consequences
- High: 157 draws / 273k triangles. Medium: 76 / 94k. Low: 37 / 44k.
- Baked scenery can't change color per object at runtime. Anything that must (damage states, lights switching on) stays a separate mesh, or is rebuilt when it changes.
- Merged scenery is one object for raycasts; picking individual props will use the spatial index from B06, not the scene graph.
