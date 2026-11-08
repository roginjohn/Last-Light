import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

const P = CONTENT.balance.player;
const BOXES = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));

describe('Rook on the real mockup-16 street (B06 "done when")', () => {
  const hitsByRun: number[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    it(`sprinting and dodging toward ${Math.round((a * 180) / Math.PI)}° never ends up inside a building, car, fence or prop`, () => {
      const sim = new Simulation(i);
      sim.collision.addBoxes(BOXES);
      const p = registerPlayer(sim, CONTENT, { x: 0, z: 2.2 });
      const out = { x: 0, z: 0 };
      let hits = 0;
      for (let t = 0; t < 400; t++) {
        // Wiggle the heading so Rook scrapes along walls instead of only hitting them head-on.
        const h = a + Math.sin(t * 0.07) * 0.6;
        sim.commands.push('player/input', { move: { x: Math.sin(h), z: Math.cos(h) }, sprint: true, crouch: false, dodge: t % 9 === 0 });
        sim.step();
        p.Player.stamina[p.eid] = P.staminaMax;
        const x = sim.c.Transform.x[p.eid]!,
          z = sim.c.Transform.z[p.eid]!;
        // Shrunk 1 cm: touching a wall is fine, being inside one is not.
        expect(sim.collision.resolve(x, z, P.radius - 0.01, out), `tick ${t} at ${x.toFixed(2)},${z.toFixed(2)}`).toBe(false);
        if (sim.collision.resolve(x, z, P.radius + 0.02, out)) hits++;
      }
      hitsByRun.push(hits);
    });
  }
  it('those runs really did run into things', () => {
    expect(hitsByRun.filter((h) => h > 0).length).toBeGreaterThanOrEqual(4);
  });
});
