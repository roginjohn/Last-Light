import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { PlayerState, registerPlayer, type PlayerHandle } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';

const P = CONTENT.balance.player;
type Press = Partial<{ sprint: boolean; crouch: boolean; dodge: boolean }>;
const input = (x: number, z: number, extra: Press = {}) => ({ move: { x, z }, sprint: false, crouch: false, dodge: false, ...extra });

function setup(): { sim: Simulation; p: PlayerHandle; tick: (x?: number, z?: number, extra?: Press) => void } {
  const sim = new Simulation(1);
  const p = registerPlayer(sim, CONTENT);
  const tick = (x = 0, z = 0, extra: Press = {}) => {
    sim.commands.push('player/input', input(x, z, extra));
    sim.step();
  };
  return { sim, p, tick };
}
const speed = (sim: Simulation, e: number) => Math.hypot(sim.c.Velocity.x[e]!, sim.c.Velocity.z[e]!);
const ticksFor = (seconds: number) => Math.round(seconds / SIM_STEP);

describe('Rook controller (B06)', () => {
  it('accelerates to walk, sprint and crouch speeds from data', () => {
    const { sim, p, tick } = setup();
    for (let i = 0; i < 20; i++) tick(1, 0);
    expect(speed(sim, p.eid)).toBeCloseTo(P.walkSpeed, 4);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Walk);
    for (let i = 0; i < 20; i++) tick(1, 0, { sprint: true });
    expect(speed(sim, p.eid)).toBeCloseTo(P.sprintSpeed, 4);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Sprint);
    tick(1, 0, { crouch: true });
    for (let i = 0; i < 20; i++) tick(1, 0);
    expect(speed(sim, p.eid)).toBeCloseTo(P.crouchSpeed, 4);
    expect(p.Player.state[p.eid]).toBe(PlayerState.CrouchWalk);
    tick(0, 0, { crouch: true }); // toggles back up
    for (let i = 0; i < 20; i++) tick();
    expect(speed(sim, p.eid)).toBe(0);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Idle);
  });

  it('takes acceleration time to reach speed (weight, not instant)', () => {
    const { sim, p, tick } = setup();
    tick(1, 0);
    expect(speed(sim, p.eid)).toBeCloseTo(P.acceleration * SIM_STEP, 4);
  });

  it('sprinting drains stamina, runs dry, then needs a minimum back before sprinting again', () => {
    const { sim, p, tick } = setup();
    const toEmpty = Math.ceil(P.staminaMax / (P.sprintDrain * SIM_STEP));
    for (let i = 0; i < toEmpty + 20; i++) tick(1, 0, { sprint: true });
    expect(p.Player.stamina[p.eid]).toBeLessThan(P.sprintMinStamina);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Walk); // too tired to sprint
    expect(speed(sim, p.eid)).toBeCloseTo(P.walkSpeed, 3);
    // Holding sprint: walk through the regen delay, then sprint again once stamina passes the minimum.
    let waited = 0;
    while (p.Player.state[p.eid] !== PlayerState.Sprint && waited < 200) {
      tick(1, 0, { sprint: true });
      waited++;
    }
    expect(p.Player.state[p.eid]).toBe(PlayerState.Sprint);
    expect(waited).toBeLessThanOrEqual(ticksFor(P.regenDelay + P.sprintMinStamina / P.staminaRegen) + 2);
  });

  it('stamina regenerates only after the delay', () => {
    const { p, tick } = setup();
    tick(1, 0, { dodge: true });
    const after = p.Player.stamina[p.eid]!;
    expect(after).toBeCloseTo(P.staminaMax - P.dodgeCost, 4);
    for (let i = 0; i < ticksFor(P.regenDelay) - 1; i++) tick();
    expect(p.Player.stamina[p.eid]).toBeCloseTo(after, 4);
    for (let i = 0; i < 10; i++) tick();
    expect(p.Player.stamina[p.eid]!).toBeGreaterThan(after);
  });

  it('a dodge bursts in the stick direction with invulnerability frames at the start', () => {
    const { sim, p, tick } = setup();
    tick(0, 1, { dodge: true });
    expect(p.Player.state[p.eid]).toBe(PlayerState.Dodge);
    expect(p.isInvulnerable(p.eid)).toBe(true);
    const iframes: boolean[] = [true];
    let dodgeTicks = 1;
    while (p.Player.dodgeLeft[p.eid]! > 0) {
      tick(0, 1);
      dodgeTicks++;
      iframes.push(p.isInvulnerable(p.eid));
    }
    // A dodge lasts whole ticks: ceil(duration / step). Invulnerability is a prefix of it.
    expect(dodgeTicks).toBe(Math.ceil(P.dodgeDuration / SIM_STEP - 1e-9));
    const iframeCount = iframes.indexOf(false);
    expect(iframes.slice(iframeCount).every((v) => !v)).toBe(true);
    expect(iframeCount).toBeGreaterThanOrEqual(Math.floor(P.dodgeIframes / SIM_STEP));
    expect(iframeCount).toBeLessThanOrEqual(Math.ceil(P.dodgeIframes / SIM_STEP));
    expect(sim.c.Transform.z[p.eid]).toBeCloseTo(P.dodgeSpeed * dodgeTicks * SIM_STEP, 3);
    expect(sim.c.Transform.x[p.eid]).toBeCloseTo(0, 6);
  });

  it('dodges forward when standing still', () => {
    const { sim, p, tick } = setup();
    for (let i = 0; i < 10; i++) tick(1, 0); // face +x
    for (let i = 0; i < 20; i++) tick(); // stop
    const x0 = sim.c.Transform.x[p.eid]!;
    tick(0, 0, { dodge: true });
    expect(sim.c.Transform.x[p.eid]! - x0).toBeCloseTo(P.dodgeSpeed * SIM_STEP, 4);
  });

  it('input buffering: a press just before the dodge ends still dodges; an earlier one does not', () => {
    const buffered = setup();
    buffered.tick(1, 0, { dodge: true });
    const dodgeTicks = ticksFor(P.dodgeDuration) + ticksFor(P.dodgeCooldown);
    const pressAt = dodgeTicks - Math.floor(P.inputBuffer / SIM_STEP); // inside the buffer window
    for (let i = 1; i < dodgeTicks + 3; i++) buffered.tick(1, 0, { dodge: i === pressAt });
    expect(buffered.p.Player.stamina[buffered.p.eid]).toBeCloseTo(P.staminaMax - 2 * P.dodgeCost, 3);

    const early = setup();
    early.tick(1, 0, { dodge: true });
    for (let i = 1; i < dodgeTicks + 3; i++) early.tick(1, 0, { dodge: i === 1 }); // far too early: dropped
    expect(early.p.Player.stamina[early.p.eid]).toBeCloseTo(P.staminaMax - P.dodgeCost, 3);
  });

  it('no dodge without enough stamina', () => {
    const { p, tick } = setup();
    p.Player.stamina[p.eid] = P.dodgeCost - 1;
    p.Player.regenWait[p.eid] = 10;
    tick(1, 0, { dodge: true });
    expect(p.Player.state[p.eid]).not.toBe(PlayerState.Dodge);
  });

  it('presses arriving between ticks are not lost (two frames, one tick)', () => {
    const { sim, p } = setup();
    sim.commands.push('player/input', input(1, 0, { dodge: true }));
    sim.commands.push('player/input', input(1, 0));
    sim.step();
    expect(p.Player.state[p.eid]).toBe(PlayerState.Dodge);
  });

  it('keeps moving on ticks with no new input (slow frames run several ticks)', () => {
    const { sim, p, tick } = setup();
    for (let i = 0; i < 20; i++) tick(1, 0);
    sim.step();
    sim.step();
    expect(speed(sim, p.eid)).toBeCloseTo(P.walkSpeed, 4);
  });
});

describe('Rook vs walls (B06 "done when")', () => {
  it('never tunnels through a thin wall at max speed, from any angle, with dodge spam', () => {
    const r = P.radius;
    for (let a = -1.2; a <= 1.2; a += 0.3) {
      const sim = new Simulation(2);
      sim.collision.addBox({ x: 3, z: 0, hw: 0.05, hd: 1000, rot: 0 }); // 10 cm wall, face at x = 2.95, no way round
      const p = registerPlayer(sim, CONTENT);
      for (let t = 0; t < 300; t++) {
        sim.commands.push('player/input', input(Math.cos(a), Math.sin(a), { sprint: true, dodge: t % 7 === 0 }));
        sim.step();
        p.Player.stamina[p.eid] = P.staminaMax; // keep sprinting and dodging at full speed
        expect(sim.c.Transform.x[p.eid]!, `angle ${a.toFixed(1)} tick ${t}`).toBeLessThanOrEqual(2.95 - r + 1e-4);
      }
    }
  });

  it('slides along a wall instead of sticking to it', () => {
    const sim = new Simulation(3);
    sim.collision.addBox({ x: 0, z: 2, hw: 30, hd: 0.5, rot: 0 }); // face at z = 1.5
    const p = registerPlayer(sim, CONTENT);
    for (let t = 0; t < 40; t++) {
      sim.commands.push('player/input', input(Math.SQRT1_2, Math.SQRT1_2));
      sim.step();
    }
    expect(sim.c.Transform.z[p.eid]).toBeCloseTo(1.5 - P.radius, 3);
    expect(sim.c.Transform.x[p.eid]!).toBeGreaterThan(2); // kept moving along the wall
  });

  it('zombies collide too', async () => {
    const { registerZombies } = await import('../../src/sim/zombies');
    const sim = new Simulation(4);
    sim.collision.addBox({ x: 0, z: 0, hw: 50, hd: 50, rot: 0 }); // spawn everyone inside a solid block
    const { spawned } = registerZombies(sim, CONTENT, ['street-demo']);
    sim.step();
    for (const e of spawned) {
      const x = sim.c.Transform.x[e]!,
        z = sim.c.Transform.z[e]!;
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(49); // pushed out to the edge
    }
  });
});
