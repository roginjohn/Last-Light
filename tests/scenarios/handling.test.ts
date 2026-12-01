import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import type { Vehicle } from '../../src/content/schemas';
import { SIM_STEP } from '../../src/core/fixedStep';
import { ramOutcome, zombieMass } from '../../src/sim/vehicles/contact';
import { controlsFor, forwardSpeed, fuelUsed, stepCar, type Car, type DriveInput } from '../../src/sim/vehicles/handling';

const V = CONTENT.balance.vehicles;
const D = V.drive;
const def = (id: string): Vehicle => V.vehicles.find((x) => x.id === id)!;
const pickup = def('pickup').handling!;
const steps = (s: number) => Math.round(s / SIM_STEP);
const ROAD = { top: 1, grip: 1 };

/** A car alone on flat road, driven by a fixed input for `s` seconds. */
function run(c: Car, input: DriveInput, s: number, top = 20, h = pickup, surface = ROAD): Car {
  for (let i = 0; i < steps(s); i++) stepCar(c, controlsFor(c, input, h), h, top, h.accel, surface, SIM_STEP);
  return c;
}
const car = (heading = 0, speed = 0): Car => ({ x: 0, z: 0, heading, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed });
const GO: DriveInput = { mx: 0, mz: 1, brake: false };

describe('driving (B35): handling regressions', () => {
  it('pulls away briskly and tops out at its top speed', () => {
    const c = run(car(), GO, 2);
    expect(forwardSpeed(c)).toBeGreaterThan(10); // ~0–36 km/h in 2 s
    run(c, GO, 6);
    expect(forwardSpeed(c)).toBeCloseTo(20, 1);
    expect(c.x).toBeCloseTo(0, 6); // dead straight
  });

  it('off the road it tops out lower; letting go it rolls to a stop; the brake stops it far sooner', () => {
    expect(forwardSpeed(run(car(), GO, 10, 20, pickup, { top: pickup.offroad, grip: 0.8 }))).toBeCloseTo(20 * pickup.offroad, 1);
    const coast = run(car(0, 20), { mx: 0, mz: 0, brake: false }, 30);
    expect(forwardSpeed(coast)).toBe(0);
    const braked = run(car(0, 20), { mx: 0, mz: 0, brake: true }, 3);
    expect(forwardSpeed(braked)).toBe(0);
    expect(braked.z).toBeLessThan((20 * 20) / (2 * pickup.brake) + 3); // stopping distance ≈ v²/2a
    expect(braked.z).toBeLessThan(coast.z / 3);
  });

  it('it can’t turn standing still; at walking pace it turns on about its turning circle', () => {
    const still = run(car(), { mx: 1, mz: 0, brake: true }, 1);
    expect(still.heading).toBe(0);
    // Hold full lock at 5 m/s: a quarter turn takes about (π/2)·R / v, R = wheelbase / tan(steer).
    const c = car(0, 5);
    const R = pickup.wheelbase / Math.tan(pickup.steer);
    let t = 0;
    while (c.heading < Math.PI / 2 && t < 10) {
      stepCar(c, { throttle: 0.2, steer: 1, brake: false }, pickup, 5, pickup.accel, ROAD, SIM_STEP);
      t += SIM_STEP;
    }
    expect(t).toBeGreaterThan((((Math.PI / 2) * R) / 5) * 0.7);
    expect(t).toBeLessThan((((Math.PI / 2) * R) / 5) * 1.5);
  });

  it('points where the stick points: a turn to the right ends heading right', () => {
    const c = run(car(0, 10), { mx: 1, mz: 0, brake: false }, 4);
    expect(Math.abs(c.heading - Math.PI / 2)).toBeLessThan(0.1);
    expect(forwardSpeed(c)).toBeGreaterThan(5);
  });

  it('the stick behind: it brakes first, backs up turning (a three-point turn), then drives off the way the stick points', () => {
    const c = car(0, 15);
    const back: DriveInput = { mx: 0.05, mz: -1, brake: false };
    expect(controlsFor(c, back, pickup)).toMatchObject({ brake: true, throttle: 0 });
    run(c, back, 2.5);
    expect(controlsFor(c, back, pickup).throttle).toBeLessThan(0); // backing up now
    expect(forwardSpeed(c)).toBeGreaterThanOrEqual(-20 * pickup.reverse - 1e-6);
    run(c, back, 8);
    expect(Math.abs(Math.atan2(Math.sin(c.heading - Math.PI), Math.cos(c.heading - Math.PI)))).toBeLessThan(0.3); // turned round
    expect(forwardSpeed(c)).toBeGreaterThan(5); // and driving forward
  });

  it('the handbrake lets the tail slide; on the road, sideways slip dies away fast', () => {
    const slip = (brake: boolean) => {
      const c: Car = { x: 0, z: 0, heading: 0, vx: 5, vz: 15 }; // sliding sideways at 5 m/s
      stepCar(c, { throttle: 0, steer: 0, brake }, pickup, 20, pickup.accel, ROAD, 0.25);
      return Math.abs(c.vx);
    };
    expect(slip(false)).toBeLessThan(5 * 0.3);
    expect(slip(true)).toBeGreaterThan(slip(false));
  });

  it('the same inputs drive the same line (deterministic)', () => {
    const lap = () => {
      const c = car();
      for (let i = 0; i < steps(12); i++) {
        const a = i * 0.01;
        stepCar(
          c,
          controlsFor(c, { mx: Math.sin(a), mz: Math.cos(a), brake: i % 97 < 5 }, pickup),
          pickup,
          20,
          pickup.accel,
          ROAD,
          SIM_STEP,
        );
      }
      return [c.x, c.z, c.heading].map((n) => n.toFixed(6)).join(',');
    };
    expect(lap()).toBe(lap());
  });

  it('the bicycle is slow and nimble, the motorbike quick off the line', () => {
    const bike = def('bicycle').handling!,
      moto = def('motorbike').handling!;
    expect(bike.wheelbase / Math.tan(bike.steer)).toBeLessThan(pickup.wheelbase / Math.tan(pickup.steer));
    expect(forwardSpeed(run(car(), GO, 2, 26, moto))).toBeGreaterThan(forwardSpeed(run(car(), GO, 2, 20, pickup)));
  });
});

describe('driving (B35): fuel math', () => {
  it('litres per km at its rate, a trailer costs more, idling burns a little, the bicycle burns nothing', () => {
    expect(fuelUsed(1000, 2.5, 0, 0)).toBeCloseTo(2.5, 9);
    expect(fuelUsed(400, 2.5, 0, 0)).toBeCloseTo(1, 9); // mockup 25: 1 L / 400 m
    expect(fuelUsed(1000, 2.5, 0, 0, D.towFuel)).toBeCloseTo(2.5 * D.towFuel, 9);
    expect(fuelUsed(0, 2.5, D.idle, 3600)).toBeCloseTo(D.idle, 9);
    expect(fuelUsed(1000, 0, D.idle, 3600)).toBe(0);
    // A full 60 L tank on a V6 (2.5 L/km): 24 km of road.
    expect(60 / fuelUsed(1000, 2.5, 0, 0)).toBeCloseTo(24, 6);
  });
});

describe('driving (B35): ramming', () => {
  it('walkers go under a fast pickup; slow, they’re only pushed; a Brute stops it dead; a bicycle rams nothing', () => {
    const walker = zombieMass(CONTENT.zombies.get('walker').knockbackResist);
    const brute = zombieMass(CONTENT.zombies.get('brute').knockbackResist);
    expect(brute).toBeGreaterThan(walker * 2);
    const fast = ramOutcome(15, pickup.mass, walker, 0, D, false);
    expect(fast.damage).toBeGreaterThan(CONTENT.zombies.get('walker').health);
    expect(fast.keep).toBeGreaterThan(0.85);
    expect(ramOutcome(15, pickup.mass, walker, 1, D, false).damage).toBeGreaterThan(fast.damage); // a ram bar hits harder
    expect(ramOutcome(2, pickup.mass, walker, 0, D, false)).toMatchObject({ damage: 0, stopped: false });
    expect(ramOutcome(15, pickup.mass, brute, 2, D, true)).toMatchObject({ damage: 0, keep: 0, stopped: true });
    expect(ramOutcome(6, def('bicycle').handling!.mass, walker, 0, D, false).stopped).toBe(true);
  });
});
