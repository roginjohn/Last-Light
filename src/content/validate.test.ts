import { describe, expect, it } from 'vitest';
import { CONTENT } from '.';
import PLAYER from './balance/player.json';
import { buildContent, formatIssues } from './validate';

import { base, first, list, messages } from './validateFixture';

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

  it('grips (B63): a tool he uses is held, weapons keep weapon grips, only a worn light goes in the off hand', () => {
    const files = base();
    list(files, 'items/a.json').push(
      { id: 'shovel', name: 'Shovel', category: 'tool', stack: 1, weight: 2, description: '', tool: 'pickaxe' },
      { id: 'lamp', name: 'Lamp', category: 'tool', stack: 1, weight: 1, description: '', grip: 'light' },
      { id: 'torch', name: 'Torch', category: 'tool', stack: 1, weight: 1, description: '', equip: 'tool', charge: 60, grip: 'light' },
    );
    (list(files, 'items/a.json')[1] as Record<string, unknown>).grip = 'rod'; // the crowbar
    expect(messages(files)).toEqual([
      'items/a.json [1].grip: weapon "crowbar" can\'t use the "rod" grip',
      'items/a.json [2].grip: tool "shovel" needs a grip: Rook holds it while he uses it',
      'items/a.json [3].grip: only a worn light with a charge goes in the off hand ("light")',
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

  it('formats issues for humans', () => {
    expect(formatIssues([{ file: 'items/a.json', where: '[0].id', message: 'bad' }])).toBe('  content/items/a.json [0].id: bad');
  });

  it('the shipped content loads', () => {
    expect(CONTENT.items.size).toBeGreaterThan(0);
    expect(CONTENT.spawns.has('street-demo')).toBe(true);
    expect(CONTENT.nights.get('first-night').base).toBe('pinewood-home');
  });
});
