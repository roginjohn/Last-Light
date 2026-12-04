import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../src/content';
import { SIM_STEP } from '../../src/core/fixedStep';
import { getNoise, type SensedPoint } from '../../src/sim/ai/senses';
import { registerArsenal } from '../../src/sim/arsenal';
import { getCombat } from '../../src/sim/combat';
import { registerInventory } from '../../src/sim/inventory';
import { loadParts, saveParts } from '../../src/sim/persist';
import { registerPlayer } from '../../src/sim/player';
import { registerRoster } from '../../src/sim/roster';
import { Simulation } from '../../src/sim/simulation';
import { getZombies } from '../../src/sim/zombies';

const W = (id: string) => CONTENT.weapons.get(id);

/** Rook in the open (no walls in a test world) with his inventory, the zombies and the arsenal. */
function game(seed: number | string = 7, opts: { roster?: boolean } = {}) {
  const sim = new Simulation(seed);
  const p = registerPlayer(sim, CONTENT, { x: 0, z: 0 });
  const inv = registerInventory(sim, CONTENT, p, { stash: true });
  const zombies = getZombies(sim, CONTENT);
  const roster = opts.roster ? registerRoster(sim, CONTENT, p, inv) : null;
  const arsenal = registerArsenal(sim, CONTENT, inv, p)!;
  const combat = getCombat(sim, CONTENT);
  const T = sim.c.Transform;
  let attack = false,
    aim = { x: 0, z: 0 };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false, interact: false, attack, aim });
      sim.step();
    }
  };
  const seconds = (s: number) => step(Math.round(s / SIM_STEP));
  const place = (e: number, x: number, z: number) => {
    T.x[e] = T.px[e] = x;
    T.z[e] = T.pz[e] = z;
  };
  /** A zombie that stands still (no leash to wander) at (x, z). */
  const spawn = (id: string, x: number, z: number) => zombies.spawn(id, x, z, 0.01);
  /** Puts an item in the backpack and wields/wears it (a ranged weapon is raised). */
  const wield = (item: string) => {
    expect(inv.give(item, 1)).toBe(0);
    const slot = inv.backpack.slots.findIndex((s) => s?.item === item);
    expect(inv.apply({ kind: 'use', from: 'backpack', slot })).toBe(true);
  };
  /** One press of attack aiming at (x, z), then `s` seconds more (a whole cooldown fires once per call). */
  const fire = (x: number, z: number, s = 0.2) => {
    attack = true;
    aim = { x: x - T.x[p.eid]!, z: z - T.z[p.eid]! };
    step();
    attack = false;
    seconds(s);
  };
  const use = (item: string) => {
    const slot = inv.backpack.slots.findIndex((s) => s?.item === item);
    inv.apply({ kind: 'use', from: 'backpack', slot });
  };
  const aimAt = (x: number, z: number) => (aim = { x: x - T.x[p.eid]!, z: z - T.z[p.eid]! });
  const hp = (e: number) => combat.Health.hp[e]!;
  const events: { type: string; data: Record<string, unknown> }[] = [];
  for (const k of ['arsenal/fired', 'arsenal/empty', 'arsenal/broke', 'arsenal/mod', 'arsenal/landed', 'arsenal/blast'] as const)
    sim.events.on(k, (data) => events.push({ type: k, data: { ...data } }));
  const fired = () => events.filter((e) => e.type === 'arsenal/fired');
  return { sim, p, inv, zombies, roster, arsenal, combat, T, step, seconds, place, spawn, wield, fire, use, aimAt, hp, events, fired };
}

describe('ranged weapons (B50): raised with the swap key, a shot per press, ammo from the pack', () => {
  it('swap toggles the ranged weapon and the melee one in the belt; Attack then draws and fires a projectile that hits', () => {
    const g = game();
    g.wield('bow');
    expect(g.inv.raised(), 'wielding a ranged weapon raises it').toBe(true);
    g.inv.apply({ kind: 'cycle' });
    expect(g.inv.raised(), 'swap: back to the crowbar').toBe(false);
    expect(g.p.attack.weaponId(g.p.eid)).toBe('crowbar');
    g.inv.apply({ kind: 'cycle' });
    expect(g.inv.raised()).toBe(true);
    g.inv.give('arrow', 5);
    const z = g.spawn('walker', 0, 10);
    const hp = g.hp(z);
    g.fire(0, 10);
    g.seconds(1);
    expect(g.fired()).toHaveLength(1);
    expect(g.inv.backpack.count('arrow')).toBe(4);
    expect(hp - g.hp(z)).toBeGreaterThanOrEqual(W('bow').damage * 0.99);
    expect(g.p.attack.A.weapon[g.p.eid], 'the crowbar stays in the belt').toBeGreaterThanOrEqual(0);
  });

  it('with no ammo it clicks dry and nothing flies', () => {
    const g = game();
    g.wield('pistol');
    g.fire(0, 10);
    g.seconds(0.5);
    expect(g.fired()).toHaveLength(0);
    expect(g.events.some((e) => e.type === 'arsenal/empty')).toBe(true);
  });

  it('shots don’t go through walls, and an arrow can be picked up where it stopped', () => {
    const g = game(11);
    g.sim.collision.addBox({ x: 0, z: 6, hw: 30, hd: 0.2, rot: 0 }); // a long wall, no way round
    g.wield('bow');
    g.inv.give('arrow', 30);
    const z = g.spawn('walker', 0, 10);
    for (let i = 0; i < 12; i++) g.fire(0, 10, W('bow').cooldown + SIM_STEP);
    g.seconds(1);
    expect(g.hp(z)).toBe(CONTENT.zombies.get('walker').health);
    expect(g.inv.drops.length, 'some arrows lie short of the wall').toBeGreaterThan(0);
    const d = g.inv.drops[0]!;
    expect(d.z).toBeLessThan(6);
    expect(d.items.count('arrow')).toBeGreaterThan(0);
  });

  it('a rifle round passes through a line of zombies; the shotgun spreads its pellets over a crowd', () => {
    const g = game();
    g.wield('rifle');
    g.inv.give('rifle-ammo', 2);
    const line = [8, 10, 12].map((z) => g.spawn('walker', 0, z));
    g.fire(0, 8);
    g.seconds(1);
    expect(line.filter((e) => g.hp(e) < CONTENT.zombies.get('walker').health)).toHaveLength(1 + W('rifle').shot!.pierce);

    const s = game(5);
    s.wield('shotgun');
    s.inv.give('shells', 1);
    const crowd = [-1.2, 0, 1.2].map((x) => s.spawn('walker', x, 5));
    s.fire(0, 5);
    s.seconds(1);
    expect(crowd.filter((e) => s.hp(e) < CONTENT.zombies.get('walker').health).length).toBeGreaterThanOrEqual(2);
  });

  it('a crossbow bolt ignores half an armored walker’s armor', () => {
    const g = game();
    g.wield('crossbow');
    g.inv.give('bolt', 1);
    const z = g.spawn('armored-walker', 0, 8);
    const def = CONTENT.zombies.get('armored-walker');
    g.fire(0, 8);
    g.seconds(1);
    const dealt = def.health - g.hp(z);
    const plain = W('crossbow').damage * (1 - def.armor);
    expect(dealt).toBeGreaterThan(plain * 1.2);
  });

  it('shots wear the weapon: at 0 it breaks and the hand goes back to melee', () => {
    const g = game();
    g.wield('slingshot');
    g.inv.give('pebble', 10);
    const slot = g.inv.equipment.slots.findIndex((s) => s?.item === 'slingshot');
    g.inv.equipment.slots[slot]!.durability = 2;
    for (let i = 0; i < 3; i++) g.fire(0, 10, W('slingshot').cooldown + SIM_STEP);
    expect(g.fired()).toHaveLength(2);
    expect(g.inv.equipment.slots[slot]).toBeNull();
    expect(g.inv.raised()).toBe(false);
    expect(g.events.some((e) => e.type === 'arsenal/broke' && e.data.weapon === 'slingshot')).toBe(true);
  });
});

describe('noise (B50): guns are heard far off and pull roaming hordes; bows and slingshots aren’t', () => {
  const heard = (g: ReturnType<typeof game>, x: number, z: number, hearing: number) => {
    const out: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
    return getNoise(g.sim).heard(x, z, hearing, g.sim.tick * SIM_STEP, CONTENT.balance.ai.memory, out);
  };

  it('a gunshot pulls a roaming horde toward Rook; a bow shot at the same spot doesn’t reach it', () => {
    const R = CONTENT.balance.roster!.hordes;
    const run = (weapon: string, ammo: string) => {
      const g = game(3, { roster: true });
      const h = g.roster!.hordes.list()[0]!;
      const away = R.spot + 15; // out of sight of the dot: it only hears
      g.place(g.p.eid, h.x + away, h.z);
      g.wield(weapon);
      g.inv.give(ammo, 20);
      const d0 = Math.hypot(h.x - g.T.x[g.p.eid]!, h.z - g.T.z[g.p.eid]!);
      const target = { x: g.T.x[g.p.eid]! + 10, z: g.T.z[g.p.eid]! };
      g.fire(target.x, target.z);
      const wasHeard = heard(g, h.x, h.z, R.hear);
      for (let i = 0; i < 6; i++) g.fire(target.x, target.z, W(weapon).cooldown + 0.4);
      return { heard: wasHeard, closer: d0 - Math.hypot(h.x - g.T.x[g.p.eid]!, h.z - g.T.z[g.p.eid]!), shots: g.fired().length };
    };
    const rifle = run('rifle', 'rifle-ammo');
    const bow = run('bow', 'arrow');
    expect(rifle.shots).toBeGreaterThanOrEqual(6);
    expect(rifle.heard, 'the horde hears the rifle').toBe(true);
    expect(bow.heard, 'not the bow').toBe(false);
    expect(rifle.closer, 'and drifts toward it').toBeGreaterThan(R.speed * 6);
  });

  it('every gun is heard farther than any zombie can hear; quiet weapons stay under a walker’s hearing', () => {
    const hearing = Math.max(...CONTENT.zombies.all.map((z) => z.hearingRange));
    const walker = CONTENT.zombies.get('walker').hearingRange;
    for (const w of CONTENT.weapons.all.filter((x) => x.shot)) {
      if (w.shot!.gun) expect(w.noise, w.id).toBeGreaterThan(hearing);
      else expect(w.noise, w.id).toBeLessThan(walker / 2);
    }
  });

  it('a silencer quiets a gun for its shots, then it’s worn out', () => {
    const g = game();
    g.wield('pistol');
    g.inv.give('pistol-ammo', 30);
    g.inv.give('silencer', 1);
    g.use('silencer');
    expect(g.events.find((e) => e.type === 'arsenal/mod')?.data.weapon).toBe('pistol');
    const shots = CONTENT.items.get('silencer').mod!.shots!;
    for (let i = 0; i < shots + 1; i++) g.fire(0, 10, W('pistol').cooldown + SIM_STEP);
    const f = g.fired();
    expect(f).toHaveLength(shots + 1);
    expect(f[0]!.data.silenced).toBe(true);
    expect(f[0]!.data.noise).toBeCloseTo(W('pistol').noise * CONTENT.items.get('silencer').mod!.noise!, 5);
    expect(f[shots]!.data.silenced).toBe(false);
    expect(g.events.some((e) => e.type === 'arsenal/broke' && e.data.mod === 'silencer')).toBe(true);
  });
});

describe('throwables (B50): luring and crowd control', () => {
  it('a bottle lands where Rook aims (short of walls) and makes a noise there', () => {
    const g = game();
    g.inv.give('bottle', 1);
    g.aimAt(0, 12);
    g.step();
    g.use('bottle');
    g.seconds(2);
    const landed = g.events.find((e) => e.type === 'arsenal/landed')!;
    expect(landed.data.z).toBeCloseTo(12, 0);
    const out: SensedPoint = { x: 0, z: 0, time: 0, dist: 0, range: 0 };
    expect(getNoise(g.sim).heard(0, 12 + 15, 30, g.sim.tick * SIM_STEP, 10, out)).toBe(true);
    expect(out.z).toBeCloseTo(12, 0);
    expect(g.inv.backpack.count('bottle')).toBe(0);
  });

  it('a firecracker keeps crackling: a zombie that hears it walks to it', () => {
    const g = game();
    g.inv.give('firecracker', 1);
    g.place(g.p.eid, -30, 0);
    const z = g.spawn('walker', -18, 16);
    g.aimAt(-30 + 12, 0);
    g.step();
    g.use('firecracker');
    const d0 = Math.hypot(g.T.x[z]! - -18, g.T.z[z]!);
    g.seconds(5);
    expect(Math.hypot(g.T.x[z]! - -18, g.T.z[z]!), 'it walks over (investigating, not chasing)').toBeLessThan(d0 - 2);
  });

  it('a molotov burns zombies standing in it; a pipe bomb hurts a crowd and pushes it back', () => {
    const g = game();
    g.inv.give('molotov', 1);
    const z = g.spawn('walker', 0, 8);
    g.aimAt(0, 8);
    g.step();
    g.use('molotov');
    g.seconds(4);
    expect(g.hp(z)).toBeLessThan(CONTENT.zombies.get('walker').health - 20);

    const b = game(9);
    b.inv.give('pipe-bomb', 1);
    const crowd = [
      [0, 10],
      [1.5, 10],
      [-1.5, 10.5],
      [0, 12.5],
    ].map(([x, zz]) => b.spawn('walker', x!, zz!));
    b.aimAt(0, 10);
    b.step();
    b.use('pipe-bomb');
    b.seconds(4);
    const blast = b.events.find((e) => e.type === 'arsenal/blast')!;
    expect(blast.data.hits).toBe(4);
    expect(crowd.every((e) => b.hp(e) < CONTENT.zombies.get('walker').health)).toBe(true);
  });
});

describe('mods (B50): grip tape, nails, a scope, a silencer', () => {
  it('grip tape and nails change the melee swing; a mod that fits nothing in hand isn’t used up', () => {
    const g = game();
    g.inv.give('scope', 1);
    g.use('scope');
    expect(g.inv.backpack.count('scope'), 'no ranged weapon: kept').toBe(1);
    expect(g.events.find((e) => e.type === 'arsenal/mod')?.data.weapon).toBe('');
    g.inv.give('nail-wrap', 1);
    g.inv.give('grip-tape', 1);
    g.use('nail-wrap');
    g.use('grip-tape');
    const crowbar = g.inv.equipment.slots.find((s) => s?.item === 'crowbar')!;
    expect(crowbar.mods?.map((m) => m.id).sort()).toEqual(['grip-tape', 'nail-wrap']);
    const z = g.spawn('walker', 0, 1.2);
    const stamina = g.p.Player.stamina[g.p.eid]!;
    g.fire(0, 1.2);
    g.seconds(W('crowbar').cooldown);
    const dealt = CONTENT.zombies.get('walker').health - g.hp(z);
    expect(dealt).toBeGreaterThanOrEqual(W('crowbar').damage * CONTENT.items.get('nail-wrap').mod!.damage! - 0.01);
    expect(stamina - g.p.Player.stamina[g.p.eid]!).toBeLessThan(W('crowbar').staminaCost);
  });

  it('a scope lets a bow reach farther', () => {
    const g = game();
    g.wield('bow');
    g.inv.give('arrow', 5);
    const far = W('bow').range + 4;
    const z = g.spawn('walker', 0, far);
    g.fire(0, far);
    g.seconds(2);
    expect(g.hp(z), 'out of range').toBe(CONTENT.zombies.get('walker').health);
    g.inv.give('scope', 1);
    g.use('scope');
    g.fire(0, far, W('bow').cooldown);
    g.seconds(2);
    expect(g.hp(z)).toBeLessThan(CONTENT.zombies.get('walker').health);
  });

  it('mods, wear and the raised hand are saved', () => {
    const g = game();
    g.wield('pistol');
    g.inv.give('silencer', 1);
    g.use('silencer');
    g.inv.give('pistol-ammo', 4);
    g.fire(0, 10);
    const data = saveParts(g.sim);
    const g2 = game(8);
    loadParts(g2.sim, JSON.parse(JSON.stringify(data)) as typeof data);
    const pistol = g2.inv.equipment.slots.find((s) => s?.item === 'pistol')!;
    expect(pistol.mods).toEqual([{ id: 'silencer', left: CONTENT.items.get('silencer').mod!.shots! - 1 }]);
    expect(pistol.durability).toBe(W('pistol').durability - 1);
    expect(g2.inv.raised()).toBe(true);
    expect(g2.arsenal.raised()).toEqual({ weapon: 'pistol', ammo: 'pistol-ammo', count: 3 });
  });
});

describe('the roster (B50): every weapon has a niche', () => {
  const ranged = CONTENT.weapons.all.filter((w) => w.shot);
  const dps = (w: (typeof ranged)[number]) => (w.damage * w.shot!.pellets) / w.cooldown;
  const best = <T>(list: readonly T[], f: (x: T) => number) => list.reduce((a, b) => (f(b) > f(a) ? b : a));
  const quiet = ranged.filter((w) => !w.shot!.gun);

  it('each ranged weapon is the best at something', () => {
    expect(best(quiet, (w) => -w.noise).id, 'quietest, and its ammo is knapped from any rock').toBe('slingshot');
    expect(best(quiet, dps).id, 'the most damage a second without being heard').toBe('bow');
    expect(best(quiet, (w) => w.damage * (1 + w.shot!.armorPierce)).id, 'the hardest quiet hit, through armor').toBe('crossbow');
    expect(best(ranged, (w) => -w.cooldown).id, 'the fastest to fire').toBe('pistol');
    expect(best(ranged, (w) => w.shot!.pellets * w.knockback).id, 'stops a crowd').toBe('shotgun');
    expect(best(ranged, (w) => w.range).id, 'reaches farthest').toBe('rifle');
    expect(best(ranged, (w) => w.damage).id, 'hits hardest').toBe('rifle');
    // Quiet ammo can be crafted (and partly found again); gun ammo is found or forged from gunpowder.
    for (const w of ranged)
      expect(
        CONTENT.recipes.all.some((r) => r.output.item === w.shot!.ammo),
        w.id,
      ).toBe(true);
  });

  it('each throwable does something no other does', () => {
    const kinds = CONTENT.items.all.filter((i) => i.throw).map((i) => i.throw!.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds.sort()).toEqual(['blast', 'cracker', 'fire', 'lure']);
  });
});

describe('the forge (B50): ammo crafting', () => {
  it('learned after Metalworking, it turns compost and logs into gunpowder, and gunpowder into rounds', async () => {
    const { BuildKit } = await import('../../src/assets');
    const { extractColliders } = await import('../../src/render/colliders');
    const { buildStreet } = await import('../../src/render/scenes/street');
    const { registerBase } = await import('../../src/sim/base');
    const { registerBuilding } = await import('../../src/sim/base/build');
    const { registerCrafting } = await import('../../src/sim/crafting');
    const { registerClock } = await import('../../src/sim/time');
    const sim = new Simulation(5);
    sim.collision.addBoxes(extractColliders(buildStreet(new BuildKit('pinewood-street'), 0)));
    const p = registerPlayer(sim, CONTENT, { x: 30, z: 0 });
    registerClock(sim, CONTENT);
    const base = registerBase(sim, CONTENT, 'pinewood-home', p);
    const inv = registerInventory(sim, CONTENT, p, { stash: true });
    for (const [item, n] of [
      ['planks', 20],
      ['nails', 30],
      ['wire', 4],
      ['scrap-metal', 60],
      ['machine-parts', 6],
      ['fuel', 4],
      ['stone', 20],
      ['compost', 6],
      ['logs', 4],
    ] as const)
      inv.stash!.add(item, n, inv.rules);
    const b = registerBuilding(sim, CONTENT, base, inv);
    const craft = registerCrafting(sim, CONTENT, inv, base);
    const step = (n = 1) => {
      for (let i = 0; i < n; i++) {
        sim.commands.push('player/input', { move: { x: 0, z: 0 }, sprint: false, crouch: false, dodge: false });
        sim.step();
      }
    };
    const total = (item: string) => inv.backpack.count(item) + (inv.stash?.count(item) ?? 0);
    expect(craft.checkLearn('forging')).toBe('parents');
    for (const tech of ['workbench-1', 'metalworking', 'forging']) {
      sim.commands.push('craft/learn', { tech });
      step();
      expect(craft.knows(tech), tech).toBe(true);
    }
    expect(craft.check('gunpowder')).toBe('station');
    let placed = false;
    for (let r = 2; r < 10 && !placed; r++)
      for (let dx = -r; dx <= r && !placed; dx++)
        for (const dz of [-r, r]) {
          const piece = { structure: 'forge', x: 30 + dx, z: dz, rot: 0 as const };
          if (b.check(piece) !== null) continue;
          sim.commands.push('build/place', piece);
          step();
          placed = true;
          break;
        }
    expect(base.standingOf('forge')).toBe(1);
    sim.commands.push('craft/queue', { recipe: 'gunpowder' });
    step();
    step(Math.ceil((CONTENT.recipes.get('gunpowder').time + 0.5) / SIM_STEP));
    expect(total('gunpowder')).toBe(2);
    sim.commands.push('craft/queue', { recipe: 'pistol-ammo' });
    step();
    step(Math.ceil((CONTENT.recipes.get('pistol-ammo').time + 0.5) / SIM_STEP));
    expect(total('pistol-ammo')).toBe(CONTENT.recipes.get('pistol-ammo').output.count);
    expect(total('gunpowder')).toBe(1);
  });
});

describe('the debug kit (B50, e2e and smoke)', () => {
  it('raises the weapon with its ammo and a throwable of each kind, and twice is no worse', () => {
    const g = game();
    for (let i = 0; i < 2; i++) {
      g.sim.commands.push('arsenal/debugKit', { weapon: 'bow', ammo: 10 });
      g.step();
    }
    expect(g.arsenal.raised()).toEqual({ weapon: 'bow', ammo: 'arrow', count: 20 });
    expect(g.inv.backpack.count('bow')).toBe(0);
    for (const t of ['bottle', 'firecracker', 'molotov', 'pipe-bomb']) expect(g.inv.backpack.count(t)).toBe(2);
  });
});
