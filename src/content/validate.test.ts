import { describe, expect, it } from 'vitest';
import { CONTENT } from '.';
import AI from './balance/ai.json';
import BASE from './balance/base.json';
import COMBAT from './balance/combat.json';
import PLAYER from './balance/player.json';
import { buildContent, formatIssues } from './validate';

/** The smallest valid content set; each test breaks one thing. */
function base(): Record<string, unknown> {
  return {
    'items/a.json': [
      { id: 'cloth', name: 'Cloth', category: 'material', stack: 50, weight: 0.1, description: '' },
      { id: 'crowbar', name: 'Crowbar', category: 'weapon', stack: 1, weight: 1.5, description: '' },
    ],
    'weapons/a.json': [
      {
        id: 'crowbar',
        class: 'melee',
        damageType: 'blunt',
        arc: 100,
        windup: 0.25,
        stagger: 0.4,
        feedback: 'medium',
        noise: 8,
        damage: 20,
        range: 1.6,
        cooldown: 0.7,
        staminaCost: 10,
        durability: 100,
        knockback: 1,
        critChance: 0.1,
      },
    ],
    'zombies/a.json': [
      {
        id: 'walker',
        name: 'Walker',
        visual: 'walker',
        behavior: 'walker',
        sightAngle: 140,
        attackRange: 0.7,
        attackWindup: 0.45,
        health: 60,
        radius: 0.3,
        armor: 0,
        knockbackResist: 0,
        speed: 1.2,
        damage: 8,
        attackInterval: 1.4,
        sightRange: 14,
        hearingRange: 22,
        xp: 15,
        structureDamage: 6,
        loot: 'drops',
      },
    ],
    'loot/a.json': [{ id: 'drops', rolls: 1, entries: [{ item: 'cloth', weight: 1, min: 1, max: 2 }] }],
    'spawns/a.json': [{ id: 'demo', leash: 2, members: [{ zombie: 'walker', x: 0, z: 0 }] }],
    'balance/player.json': structuredClone(PLAYER),
    'balance/combat.json': structuredClone(COMBAT),
    'balance/ai.json': structuredClone(AI),
    'balance/base.json': structuredClone(BASE),
    'balance/time.json': { day: 420, dusk: 90, night: 270, dawn: 30, buildSlowdown: 0.5 },
    'balance/inventory.json': {
      backpackSlots: 12,
      stashSlots: 20,
      stashReach: 4,
      bagPickup: 1.2,
      backpack: [{ item: 'cloth', count: 2 }],
      worn: [],
      stash: [],
      quickbar: ['crowbar', ''],
    },
    'bases/a.json': [
      {
        id: 'home',
        home: { x: 0, z: 0 },
        walls: [{ x: 0, z: 2, rot: 0, structure: 'plank-wall' }],
        spawnPoints: [{ id: 'road', x: 9, z: 0, radius: 2 }],
      },
    ],
    'nights/a.json': [{ id: 'n1', base: 'home', waves: [{ timeout: 60, spawns: [{ zombie: 'walker', count: 3, point: 'road' }] }] }],
    'balance/zombies.json': { wanderSpeedScale: 0.35, wanderTurn: 0.3 },
    'lootables/a.json': [
      { id: 'crate', name: 'Crate', verb: 'Pry', type: 'container', tool: 'crowbar', loot: 'drops', hold: 2, noise: 8, restock: 100 },
      { id: 'bush', name: 'Brush', verb: 'Gather', type: 'node', loot: 'drops', hold: 1, noise: 2, restock: 100, uses: 2 },
    ],
    'sites/a.json': [
      {
        id: 'street',
        lootables: [
          { kind: 'crate', x: 1, z: 1, fixed: [{ item: 'cloth', count: 3 }] },
          { kind: 'bush', x: 2, z: 2, model: 'bush' },
        ],
      },
    ],
    'balance/scavenge.json': { site: 'street', reach: 1.8, noiseEvery: 0.5, nearHome: { radius: 20, amount: 0.5 } },
    'structures/a.json': [
      {
        id: 'plank-wall',
        name: 'Plank wall',
        kind: 'wall',
        tier: 1,
        hp: 100,
        cost: [{ item: 'cloth', count: 2 }],
        tint: '#ffffff',
        description: '',
      },
    ],
    'balance/build.json': { segment: 2, radius: 14, refund: 0.5, noise: 8, ratingPerHp: 5 },
    'balance/crafting.json': { known: [], queue: 5, noise: 5 },
    'balance/director.json': {
      gap: 40,
      margin: 15,
      budget: { first: 20, growth: 1.1, cap: 200 },
      period: 7,
      floor: 0.7,
      bigNight: 1.5,
      boss: 'walker',
      roster: [{ zombie: 'walker', from: 1, share: 1, cost: 1 }],
      waves: { normal: 2, late: 3, lateFrom: 5 },
      maxPerWave: 80,
      focus: 0.6,
      health: { growth: 1.02, cap: 1.6 },
      rating: { per100: 0.04, max: 0.3 },
      noise: { loud: 7, perSecond: 0.004, max: 0.25 },
      bell: { xpBonus: 0.2 },
      breach: { stationDamage: 0.4, radius: 16, dawnPenalty: 0.15 },
    },
    'balance/survival.json': {
      food: { max: 100, drain: 0.1, start: 100, emptyDamage: 0.3 },
      water: { max: 100, drain: 0.1, start: 100, emptyDamage: 0.3 },
      activeDrain: 1.5,
      warnAt: 0.25,
      staminaStopAt: 0.1,
      regen: { rate: 0.5, needs: 0.5, calm: 8 },
      respawnFloor: 0.3,
      infection: { chance: 0.1, time: 300, damage: 0.3 },
    },
    'balance/stealth.json': {
      walkNoise: 3,
      footstepEvery: 0.5,
      crouchAware: 0.3,
      darkness: { day: 1, dusk: 0.8, night: 0.55, dawn: 0.8 },
      takedown: { reach: 1.7, behind: 70, time: 0.8 },
      flashlight: { range: 14, angle: 40, slow: 0.6, battery: 'cloth' },
    },
  };
}
const messages = (files: Record<string, unknown>) => buildContent(files).issues.map((i) => `${i.file} ${i.where}: ${i.message}`);
const list = (files: Record<string, unknown>, key: string) => files[key] as Record<string, unknown>[];
const first = (files: Record<string, unknown>, key: string): Record<string, unknown> => {
  const e = list(files, key)[0];
  if (!e) throw new Error(`fixture ${key} is empty`);
  return e;
};

describe('content validation', () => {
  it('accepts a valid set and indexes it by id', () => {
    const { content, issues } = buildContent(base());
    expect(issues).toEqual([]);
    expect(content?.items.get('cloth').stack).toBe(50);
    expect(content?.weapons.get('crowbar').damage).toBe(20);
    expect(content?.zombies.all.map((z) => z.id)).toEqual(['walker']);
    expect(content?.balance.player.walkSpeed).toBe(PLAYER.walkSpeed);
  });

  it('adding an item is a data-only change', () => {
    const files = base();
    files['items/new.json'] = [{ id: 'nails', name: 'Nails', category: 'material', stack: 200, weight: 0.01, description: '' }];
    first(files, 'loot/a.json').entries = [{ item: 'nails', weight: 1, min: 1, max: 3 }];
    const { content, issues } = buildContent(files);
    expect(issues).toEqual([]);
    expect(content?.items.get('nails').name).toBe('Nails');
  });

  it('a broken reference fails', () => {
    const files = base();
    first(files, 'zombies/a.json').loot = 'missing-table';
    first(files, 'spawns/a.json').members = [{ zombie: 'ghoul', x: 0, z: 0 }];
    first(files, 'loot/a.json').entries = [{ item: 'unobtainium', weight: 1, min: 1, max: 1 }];
    const { content } = buildContent(files);
    expect(content).toBeNull();
    expect(messages(files)).toEqual([
      'loot/a.json [0].entries[0].item: unknown item "unobtainium"',
      'spawns/a.json [0].members[0].zombie: unknown zombie "ghoul"',
      'zombies/a.json [0].loot: unknown loot table "missing-table"',
    ]);
  });

  it('weapons and weapon items must match both ways', () => {
    const files = base();
    first(files, 'items/a.json').category = 'weapon'; // cloth claims to be a weapon, with no stats
    list(files, 'weapons/a.json').push({ ...list(files, 'weapons/a.json')[0], id: 'machete' }); // stats for a missing item
    expect(messages(files)).toEqual([
      'items/a.json [0]: weapon item "cloth" has no stats in weapons/',
      'weapons/a.json [1].id: unknown item "machete"',
    ]);
  });

  it('reports schema errors with their path', () => {
    const files = base();
    Object.assign(first(files, 'items/a.json'), { stack: 0, id: 'Bad Id' });
    first(files, 'loot/a.json').entries = [{ item: 'cloth', weight: 1, min: 3, max: 1 }];
    const m = messages(files);
    expect(m).toContain('items/a.json [0].id: ids are lowercase-kebab, e.g. "scrap-metal"');
    expect(m.some((x) => x.startsWith('items/a.json [0].stack:'))).toBe(true);
    expect(m.some((x) => x.includes('min must be ≤ max'))).toBe(true);
  });

  it('rejects unknown fields, duplicate ids, unknown folders and missing balance files', () => {
    const files = base();
    Object.assign(first(files, 'items/a.json'), { colour: 'red' });
    files['items/b.json'] = [{ id: 'crowbar', name: 'Crowbar 2', category: 'tool', stack: 1, weight: 1, description: '' }];
    files['spells/a.json'] = [];
    files['balance/mystery.json'] = {};
    delete files['balance/zombies.json'];
    const m = messages(files);
    expect(m.some((x) => x.startsWith('items/a.json [0].colour:'))).toBe(true);
    expect(m).toContain('items/b.json [0].id: duplicate items id "crowbar" (first defined in items/a.json)');
    expect(m).toContain('spells/a.json : unknown content folder "spells"');
    expect(m).toContain('balance/mystery.json : unknown balance section "mystery" (add it to BALANCE_SCHEMAS)');
    expect(m).toContain('balance/zombies.json : missing balance file');
  });

  it("nights must name a real base, zombies and that base's spawn points", () => {
    const files = base();
    const [wave] = first(files, 'nights/a.json').waves as [{ spawns: unknown[] }];
    wave.spawns = [{ zombie: 'ghoul', count: 1, point: 'roof' }];
    expect(messages(files)).toEqual([
      'nights/a.json [0].waves[0].spawns[0].zombie: unknown zombie "ghoul"',
      'nights/a.json [0].waves[0].spawns[0].point: unknown spawn point of home "roof"',
    ]);
    first(files, 'nights/a.json').base = 'castle';
    expect(messages(files)).toContain('nights/a.json [0].base: unknown base "castle"');
  });

  it('starting inventory: real items, stacks that fit, wearables in distinct slots (B13)', () => {
    const files = base();
    list(files, 'items/a.json').push(
      { id: 'cap', name: 'Cap', category: 'clothing', stack: 1, weight: 0.2, description: '', equip: 'head' },
      { id: 'hat', name: 'Hat', category: 'clothing', stack: 1, weight: 0.2, description: '', equip: 'head' },
    );
    Object.assign(files['balance/inventory.json'] as object, {
      backpack: [{ item: 'cloth', count: 51 }],
      stash: [{ item: 'gold', count: 1 }],
      worn: ['cap', 'hat', 'cloth'],
      quickbar: ['laser'],
    });
    first(files, 'items/a.json').equip = 'head'; // cloth claims to be a hat: fine for a material
    (list(files, 'items/a.json')[1] as Record<string, unknown>).equip = 'tool'; // a weapon can't set equip
    expect(messages(files)).toEqual([
      'balance/inventory.json .backpack[0].count: more than one stack of "cloth" (50)',
      'balance/inventory.json .stash[0].item: unknown item "gold"',
      'balance/inventory.json .worn[1]: two items worn in the head slot',
      'balance/inventory.json .worn[2]: two items worn in the head slot',
      'balance/inventory.json .quickbar[0]: unknown item "laser"',
      'items/a.json [1].equip: weapon "crowbar" is equipped by its class, not "equip"',
    ]);
  });

  it('scavenging (B14): real loot tables, kinds and items; nodes need a model and uses; fixed finds only in containers', () => {
    const files = base();
    list(files, 'lootables/a.json').push(
      { id: 'safe', name: 'Safe', verb: 'Crack', type: 'container', loot: 'gold', hold: 2, noise: 8, restock: 100 },
      { id: 'tree', name: 'Tree', verb: 'Chop', type: 'node', tool: 'axe', loot: 'drops', hold: 2, noise: 8, restock: 100 },
    );
    const site = first(files, 'sites/a.json').lootables as Record<string, unknown>[];
    site.push(
      { kind: 'piano', x: 0, z: 0 },
      { kind: 'bush', x: 0, z: 0 },
      { kind: 'crate', x: 0, z: 0, model: 'rock', fixed: [{ item: 'cloth', count: 99 }] },
      { kind: 'bush', x: 0, z: 0, model: 'bush', fixed: [{ item: 'cloth', count: 1 }] },
    );
    (files['balance/scavenge.json'] as Record<string, unknown>).site = 'mall';
    expect(messages(files)).toEqual([
      'balance/scavenge.json .site: unknown site "mall"',
      'lootables/a.json [3]: nodes set "uses"; containers don’t',
      'lootables/a.json [2].loot: unknown loot table "gold"',
      'sites/a.json [0].lootables[2].kind: unknown lootable "piano"',
      'sites/a.json [0].lootables[3]: a node needs a "model"',
      'sites/a.json [0].lootables[4]: only nodes have a "model"',
      'sites/a.json [0].lootables[4].fixed[0].count: more than one stack of "cloth"',
      'sites/a.json [0].lootables[5].fixed: only containers have fixed items',
    ]);
  });

  it('crafting (B18): recipe items, stations and tech exist; outputs fit a stack; only stations have models; the tech tree is acyclic', () => {
    const files = base();
    (files['structures/a.json'] as unknown[]).push(
      {
        id: 'bench',
        name: 'Bench',
        kind: 'station',
        tier: 1,
        hp: 50,
        cost: [{ item: 'cloth', count: 1 }],
        tint: '#ffffff',
        model: 'workbench',
        tech: 'tools',
        description: '',
      },
      {
        id: 'odd',
        name: 'Odd',
        kind: 'station',
        tier: 1,
        hp: 50,
        cost: [{ item: 'cloth', count: 1 }],
        tint: '#ffffff',
        tech: 'magic',
        description: '',
      },
    );
    files['tech/a.json'] = [
      { id: 'tools', name: 'Tools', requires: ['metal'], cost: [], description: '' },
      { id: 'metal', name: 'Metal', requires: ['tools'], cost: [{ item: 'gold', count: 1 }], description: '' },
    ];
    files['recipes/a.json'] = [
      {
        id: 'rag',
        name: 'Rag',
        station: 'hand',
        time: 1,
        inputs: [{ item: 'cloth', count: 1 }],
        output: { item: 'cloth', count: 1 },
        group: 'material',
      },
      {
        id: 'pile',
        name: 'Pile',
        station: 'plank-wall',
        tech: 'nope',
        time: 1,
        inputs: [{ item: 'silk', count: 1 }],
        output: { item: 'crowbar', count: 2 },
        group: 'tool',
      },
    ];
    (files['balance/crafting.json'] as Record<string, unknown>).known = ['tools', 'gone'];
    expect(messages(files)).toEqual([
      'balance/crafting.json .known[1]: unknown tech "gone"',
      'recipes/a.json [1].station: "plank-wall" is neither "hand" nor a station structure',
      'recipes/a.json [1].tech: unknown tech "nope"',
      'recipes/a.json [1].inputs[0].item: unknown item "silk"',
      'recipes/a.json [1].output.count: more than one stack of "crowbar" (1)',
      'structures/a.json [2].tech: unknown tech "magic"',
      'structures/a.json [2]: a station needs a "model"',
      'tech/a.json [1].cost[0].item: unknown item "gold"',
      'tech/a.json : tech tree has a cycle: tools → metal',
    ]);
  });

  it('formats issues for humans', () => {
    expect(formatIssues([{ file: 'items/a.json', where: '[0].id', message: 'bad' }])).toBe('  content/items/a.json [0].id: bad');
  });

  it('the shipped content loads', () => {
    expect(CONTENT.items.size).toBeGreaterThan(0);
    expect(CONTENT.spawns.has('street-demo')).toBe(true);
    expect(CONTENT.nights.get('first-night').base).toBe('pinewood-home');
  });
});
