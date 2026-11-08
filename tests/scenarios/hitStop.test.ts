import { describe, expect, it } from 'vitest';
import { SimDriver } from '../../src/app/simDriver';
import { CONTENT } from '../../src/content';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

const press = (dodge: boolean) => ({ move: { x: 1, z: 0 }, sprint: false, crouch: false, dodge, attack: false });

describe('hit-stop (B08)', () => {
  it('freezes the simulation briefly, then carries on', () => {
    const driver = new SimDriver(new Simulation(1));
    driver.advance(0.1);
    const t0 = driver.sim.tick;
    driver.hitStop(0.08);
    expect(driver.advance(0.05)).toBe(0);
    expect(driver.frozen).toBe(true);
    expect(driver.sim.tick).toBe(t0);
    driver.advance(0.05); // the freeze ends 0.03 s into this frame; the rest runs
    expect(driver.frozen).toBe(false);
    driver.advance(0.1);
    expect(driver.sim.tick).toBeGreaterThan(t0);
  });

  it("doesn't block input: a dodge pressed during the freeze happens right after it", () => {
    const sim = new Simulation(1);
    const p = registerPlayer(sim, CONTENT);
    const driver = new SimDriver(sim);
    sim.commands.push('player/input', press(false));
    driver.advance(0.1);
    driver.hitStop(0.1);
    sim.commands.push('player/input', press(true)); // pressed while frozen
    driver.advance(1 / 60);
    expect(p.Player.state[p.eid]).not.toBe(PlayerState.Dodge);
    for (let i = 0; i < 10; i++) {
      sim.commands.push('player/input', press(false)); // later frames: no press
      driver.advance(1 / 60);
    }
    expect(p.Player.state[p.eid]).toBe(PlayerState.Dodge);
  });

  it('a longer hit-stop is never cut short by a shorter one', () => {
    const driver = new SimDriver(new Simulation(1));
    driver.hitStop(0.1);
    driver.hitStop(0.02);
    driver.advance(0.05);
    expect(driver.frozen).toBe(true);
  });
});
