import AI from './balance/ai.json';
import BASE from './balance/base.json';
import COMBAT from './balance/combat.json';
import PLAYER from './balance/player.json';
import POWER from './balance/power.json';
import RADIO from './balance/radio.json';
import WATER from './balance/water.json';
import FISHING from './balance/fishing.json';
import FARMING from './balance/farming.json';
import SCOUT from './balance/scout.json';
import { buildContent } from './validate';

/** A small valid content set for the validation tests (each test breaks it in one way). */
export function base(): Record<string, unknown> {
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
      dropMerge: 1.5,
      dropLife: 300,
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
    'balance/zombies.json': { wanderSpeedScale: 0.35, wanderTurn: 0.3, drownedWater: 1.5, drownedLand: 0.55, drownedPerTile: 3 },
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
    'structures/beds.json': [
      {
        id: 'bed',
        name: 'Bed',
        kind: 'bed',
        tier: 1,
        hp: 50,
        cost: [{ item: 'cloth', count: 1 }],
        tint: '#ffffff',
        model: 'bed',
        depth: 1,
        description: '',
      },
    ],
    'structures/garage.json': [
      {
        id: 'garage',
        name: 'Garage',
        kind: 'station',
        tier: 1,
        hp: 50,
        cost: [{ item: 'cloth', count: 1 }],
        tint: '#ffffff',
        model: 'garage',
        depth: 2,
        description: '',
      },
    ],
    'balance/vehicles.json': {
      garage: 'garage',
      install: 20,
      remove: 10,
      noise: 10,
      max: 4,
      wornShare: 0.6,
      strip: { tool: 'wrench', hold: 12, reach: 3, noise: 14 },
      vehicles: [
        {
          id: 'cart',
          name: 'Cart',
          obtained: 'restore',
          model: 'pickup',
          base: {},
          slots: [{ id: 'wheels', name: 'Wheels', kind: 'wheels', required: true }],
          description: '',
        },
      ],
      donors: [],
    },
    'balance/build.json': { segment: 2, radius: 14, refund: 0.5, noise: 8, ratingPerHp: 5 },
    'balance/crafting.json': { known: [], queue: 5, noise: 5 },
    'balance/progression.json': {
      trapKillShare: 0.5,
      levels: { first: 100, growth: 1.3, max: 30 },
      points: 1,
      dawn: { survive: 40, perNight: 5, defensePer100: 10 },
      craft: 2,
      blueprint: 25,
      trees: [
        { id: 'scavenger', name: 'Scavenger', description: '' },
        { id: 'fighter', name: 'Fighter', description: '' },
        { id: 'engineer', name: 'Engineer', description: '' },
        { id: 'survivor', name: 'Survivor', description: '' },
      ],
    },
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
    'balance/power.json': { ...structuredClone(POWER), fuel: 'cloth' },
    'balance/scout.json': { ...structuredClone(SCOUT), fetch: { ...SCOUT.fetch, loot: 'drops' } },
    'balance/radio.json': {
      ...structuredClone(RADIO),
      bench: 'plank-wall',
      table: RADIO.table.map((t) => ('loot' in t ? { ...t, loot: 'drops' } : { ...t })),
    },
    'balance/water.json': structuredClone(WATER),
    'balance/fishing.json': {
      ...structuredClone(FISHING),
      bait: ['cloth'],
      species: FISHING.species.map((s) => ({ ...s, item: 'cloth' })),
      junkTable: FISHING.junkTable.map((j) => ({ ...j, loot: 'drops' })),
    },
    'balance/farming.json': {
      ...structuredClone(FARMING),
      bed: 'bed',
      can: { ...FARMING.can, empty: 'cloth', full: 'cloth' },
      crops: FARMING.crops.map((c) => ({ ...c, seed: 'cloth', item: 'cloth' })),
    },
    'balance/world.json': { map: 'tiny', loadRadius: 1, unloadRadius: 2, checks: { overhang: 4, roadLane: 2, agent: 0.35, reach: 1.8 } },
    'maps/a.json': [
      {
        id: 'tiny',
        seed: 'tiny',
        tileSize: 32,
        origin: { x: -32, z: -16 },
        cols: 2,
        rows: 1,
        home: 'east',
        heightmap: 9,
        height: { amplitude: 0.5, frequency: 0.06, blend: 3 },
        roads: [{ x: 0, z: 0, len: 64, width: 6, axis: 'x' }],
        kits: [{ id: 'plain', grass: 10 }],
        tiles: [
          { id: 'west', col: 0, row: 0, kit: 'plain', props: [{ kind: 'crate', x: -10, z: 8 }] },
          { id: 'east', col: 1, row: 0, kit: 'plain' },
        ],
      },
    ],
  };
}
export const messages = (files: Record<string, unknown>) => buildContent(files).issues.map((i) => `${i.file} ${i.where}: ${i.message}`);
export const list = (files: Record<string, unknown>, key: string) => files[key] as Record<string, unknown>[];
export const first = (files: Record<string, unknown>, key: string): Record<string, unknown> => {
  const e = list(files, key)[0];
  if (!e) throw new Error(`fixture ${key} is empty`);
  return e;
};
