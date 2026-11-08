# ADR 0007: Static collision from builder footprints, swept circles

- **Status:** Accepted (B06, 2026-11-08)

## Context
B06 needs Rook (and zombies) to collide with the street. BUILD_PLAN.md §5.4 calls for colliders from builder metadata, a uniform spatial hash and circle-vs-box sliding, and "done when" requires that Rook can't pass through walls. The simulation can't import Three.js, but the geometry is built with it.

## Decision
1. **Builders declare footprints:** `solid(object, hw, hd, ox, oz)` records a local ground box on the object. `extractColliders()` (render) turns them into plain world-space boxes, taking yaw from each object's world matrix. The game loads them into `sim.collision` before baking the scene. Bushes, grass, trash and tires stay walkable.
2. **`CollisionWorld`** (sim, pure): rotated boxes in a 4 m uniform hash, candidates in insertion order (deterministic), circle push-out with corner handling and up to 4 relaxation passes.
3. **Swept movement:** each move is split into steps no longer than half the radius, so a full-speed dodge can't skip a 10 cm wall. Tested at every approach angle, and on the real street in 8 directions with sprint and dodge spam.
4. **Velocity after collision is the distance actually moved**, so pushing into a wall doesn't store speed. Facing still follows the intended direction.
5. **Bodies:** a core `Body.radius` component. The core movement system slides every body; Rook and zombies have one. Agent-vs-agent separation is B09.
6. **The camera follows the interpolated position**, not the 20 Hz tick position. Measured: steady camera steps at 30, 60 and 144 fps, versus about 6% stutter when following ticks.

## Consequences
- New props become solid by calling `solid()` in their builder; nothing else changes.
- Walls built in B10 register and unregister boxes through the same `CollisionWorld`.
- Colliders are 2D footprints: no height. Jumping, stairs and multi-level structures would need more, and aren't planned for 1.0.
