import { describe, expect, it } from 'vitest';
import { BuildKit } from '../../src/assets';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { extractColliders } from '../../src/render/colliders';
import { buildStreet } from '../../src/render/scenes/street';
import { AiState } from '../../src/sim/ai/brain';
import { registerBase } from '../../src/sim/base';
import { registerNight } from '../../src/sim/director';
import { registerInventory } from '../../src/sim/inventory';
import { registerClock } from '../../src/sim/time';
import { getCombat } from '../../src/sim/combat';
import { PlayerState, registerPlayer } from '../../src/sim/player';
import { Simulation } from '../../src/sim/simulation';
import { getZombies } from '../../src/sim/zombies';

const STREET = extractColliders(buildStreet(new BuildKit('pinewood-street'), 0));
const BASE = CONTENT.bases.get('pinewood-home');
const idle = { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false };

function scene(opts: { street?: boolean } = {}) {
  const sim = new Simulation(11);
  if (opts.street ?? true) sim.collision.addBoxes(STREET);
  const p = registerPlayer(sim, CONTENT, BASE.home);
  const base = registerBase(sim, CONTENT, BASE.id, p);
  const inv = registerInventory(sim, CONTENT, p);
  const zombies = getZombies(sim, CONTENT);
  const combat = getCombat(sim, CONTENT);
  let input: typeof idle & { interact?: boolean; attack?: boolean } = idle;
  const run = (seconds: number, until?: () => boolean) => {
    for (let t = 0; t < seconds / SIM_STEP; t++) {
      sim.commands.push('player/input', input);
      sim.step();
      if (until?.()) return true;
    }
    return false;
  };
  const setInput = (i: Partial<typeof input>) => (input = { ...idle, ...i });
  return { sim, p, base, inv, zombies, combat, run, setInput };
}

describe('base defence (B10)', () => {
  it('the home and every wall sit clear of the street', () => {
    const { sim } = scene({ street: true });
    const out = { x: 0, z: 0 };
    expect(sim.collision.resolve(BASE.home.x, BASE.home.z, 0.4, out, true)).toBe(false);
    for (const w of BASE.walls) expect(sim.collision.resolve(w.x, w.z, 0.2, out, true)).toBe(false);
  });

  it('breach: a zombie that cannot reach Rook batters the wall down, walks through and attacks', () => {
    const { sim, p, base, zombies, combat, run } = scene();
    const walker = zombies.spawn('walker', 20, 0, 2);
    zombies.brain.alert(walker);
    let broken = -1;
    sim.events.on('base/wallBroken', (e) => (broken = e.wall));
    let breaching = false;
    run(60, () => {
      breaching ||= zombies.brain.bb.state[walker] === AiState.Breach;
      return broken >= 0;
    });
    expect(breaching).toBe(true);
    expect(broken).toBeGreaterThanOrEqual(0);
    expect(base.walls.active[broken]).toBe(0);
    expect(base.standing()).toBe(BASE.walls.length - 1);
    expect(combat.Health.hp[p.eid]).toBe(CONTENT.balance.player.maxHealth); // walls held until now
    expect(run(20, () => combat.Health.hp[p.eid]! < CONTENT.balance.player.maxHealth)).toBe(true);
  });

  it('walls stop claws: a zombie on the other side can only hit the wall', () => {
    const { sim, p, zombies, combat, run } = scene();
    const walker = zombies.spawn('walker', 30, -5, 0.5);
    zombies.brain.alert(walker);
    sim.c.Transform.z[p.eid] = sim.c.Transform.pz[p.eid] = -3.4; // right behind the wall
    let wallHits = 0;
    sim.events.on('base/wallHit', () => wallHits++);
    run(6);
    expect(wallHits).toBeGreaterThan(0);
    expect(combat.Health.hp[p.eid]).toBe(CONTENT.balance.player.maxHealth);
  });

  it('holding interact repairs a damaged wall, and rebuilds a breached one', () => {
    const { sim, p, base, run, setInput } = scene();
    const i = base.walls.box.findIndex((b) => b.x === 30 && b.z === -4);
    sim.c.Transform.z[p.eid] = sim.c.Transform.pz[p.eid] = -3;
    base.walls.hp[i] = 50;
    setInput({ interact: true });
    run(1);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Repair);
    expect(base.walls.hp[i]).toBeCloseTo(50 + CONTENT.balance.base.repairRate, 0);
    // Break it (as the horde would), then rebuild.
    sim.events.emit('ai/wallHit', { eid: p.eid, wall: i, damage: 1000 });
    expect(base.walls.active[i]).toBe(0);
    const need = (base.walls.max[i]! * CONTENT.balance.base.rebuildFraction) / CONTENT.balance.base.repairRate;
    run(need + 0.2);
    expect(base.walls.active[i]).toBe(1);
    expect(sim.collision.resolve(30, -4, 0.2, { x: 0, z: 0 })).toBe(true);
    setInput({});
    run(0.2);
    expect(p.Player.state[p.eid]).not.toBe(PlayerState.Repair);
  });

  it('backpack: going down drops the bag (backpack + weapon); Rook gets up at home and walks back for it', () => {
    const { sim, p, inv, combat, zombies, run, setInput } = scene();
    const before = inv.backpack.slots.map((s) => s && { ...s });
    const T = sim.c.Transform;
    T.x[p.eid] = T.px[p.eid] = 33;
    T.z[p.eid] = T.pz[p.eid] = 2;
    p.Attack.durability[p.eid] = 42;
    const weapon = p.Attack.weapon[p.eid];
    combat.Health.hp[p.eid] = 1;
    const walker = zombies.spawn('walker', 33, 2.9, 0.5);
    zombies.brain.alert(walker);
    expect(run(5, () => p.Player.state[p.eid] === PlayerState.Down)).toBe(true);
    sim.despawn(walker);
    expect(p.Player.state[p.eid]).toBe(PlayerState.Down);
    expect(inv.bags).toHaveLength(1);
    const bag = inv.bags[0]!;
    expect(Math.hypot(bag.x - 33, bag.z - 2)).toBeLessThan(0.8);
    expect(bag.items.slots.at(-1)).toMatchObject({ item: 'crowbar', durability: 42 }); // wear kept on the item
    expect(inv.backpack.used).toBe(0);
    expect(p.Attack.weapon[p.eid]).toBe(-1);
    run(CONTENT.balance.player.respawnTime + 0.1);
    expect(T.x[p.eid]).toBeCloseTo(BASE.home.x);
    expect(T.z[p.eid]).toBeCloseTo(BASE.home.z);
    expect(inv.bags).toHaveLength(1);
    setInput({ move: { x: 0.95, z: 0.3 } });
    expect(run(5, () => inv.bags.length === 0)).toBe(true);
    expect(inv.backpack.slots).toEqual(before); // everything back where it was
    expect(p.Attack.weapon[p.eid]).toBe(weapon);
    expect(p.Attack.durability[p.eid]).toBe(42);
  });

  it('one night plays start to finish off the clock: nightfall, two waves, a quiet spell, dawn, then it waits for the next', () => {
    const { sim, zombies, run } = scene();
    const clock = registerClock(sim, CONTENT);
    const night = registerNight(sim, CONTENT, 'first-night');
    const phases: string[] = [];
    sim.events.on('night/phase', (e) => phases.push(`${e.phase}${e.phase === 'dawn' || e.phase === 'waiting' ? '' : e.wave}`));
    expect(night.phase()).toBe('waiting');
    clock.jumpTo('dusk', 1);
    expect(run(2, () => night.phase() === 'wave')).toBe(true);
    expect(clock.phase()).toBe('night');
    const def = CONTENT.nights.get('first-night');
    const total = def.waves.reduce((n, w) => n + w.spawns.reduce((m, s) => m + s.count, 0), 0);
    // The waves fit inside the night, leaving a quiet spell before dawn.
    expect(def.waves.reduce((t, w) => t + w.timeout, 0) + CONTENT.balance.director.gap * (def.waves.length - 1)).toBeLessThan(
      CONTENT.balance.time.night,
    );
    expect(run(CONTENT.balance.time.night + 5, () => clock.phase() === 'dawn')).toBe(true);
    expect(phases).toEqual(['wave0', 'gap0', 'wave1', 'clear1', 'dawn']);
    expect(night.spawned()).toBe(total);
    const hunting = () => [...zombies.brain.bb.hunter].filter((h) => h === 1).length;
    expect(hunting()).toBe(0); // stood down at dawn
    expect(run(CONTENT.balance.time.dawn + 1, () => clock.phase() === 'day')).toBe(true);
    expect(night.phase()).toBe('waiting');
    expect(clock.day()).toBe(2);
  }, 30_000);
});

describe('nav grid and breakable walls (B17 review fix)', () => {
  it('a wall off the cell lines is stamped as a breakable wall, never baked in as blocked', async () => {
    const { getNav } = await import('../../src/sim/ai/nav');
    const sim = new Simulation(1);
    sim.collision.addBox({ x: 10.5, z: 10.5, hw: 1, hd: 0.15, rot: 0 }, 1); // a wall through a cell centre
    const nav = getNav(sim, { fieldSize: 32, wallCost: 10 });
    nav.setWall(0, { x: 10.5, z: 10.5, hw: 1, hd: 0.15, rot: 0 }, true);
    const g = nav.grid();
    expect(g.isBlocked(g.cellX(10.5), g.cellZ(10.5))).toBe(false);
    expect(g.wallAt(10.5, 10.5)).toBe(0);
  });
});
