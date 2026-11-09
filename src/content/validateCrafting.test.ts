// Content checks for crafting (B18) and progression (B20); the base cases are in validate.test.ts.
import { describe, expect, it } from 'vitest';
import { base, messages } from './validateFixture';

describe('content validation: crafting and progression', () => {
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

  it('progression (B20): tiers without gaps, blueprints teach blueprint recipes and every one can be learned', () => {
    const files = base();
    const mod = [{ stat: 'loot.time', op: 'mul', value: 0.9 }];
    files['skills/a.json'] = [
      { id: 'one', name: 'One', tree: 'fighter', tier: 1, effect: 'x', modifiers: mod },
      { id: 'three', name: 'Three', tree: 'fighter', tier: 3, effect: 'x', modifiers: mod },
    ];
    (files['items/a.json'] as unknown[]).push(
      { id: 'bp-good', name: 'BP', category: 'blueprint', stack: 1, weight: 0, description: '', blueprint: 'secret' },
      { id: 'bp-bad', name: 'BP 2', category: 'material', stack: 1, weight: 0, description: '', blueprint: 'plain' },
    );
    files['recipes/a.json'] = [
      {
        id: 'secret',
        name: 'S',
        station: 'hand',
        blueprint: true,
        time: 1,
        inputs: [{ item: 'cloth', count: 1 }],
        output: { item: 'cloth', count: 1 },
        group: 'material',
      },
      {
        id: 'plain',
        name: 'P',
        station: 'hand',
        time: 1,
        inputs: [{ item: 'cloth', count: 1 }],
        output: { item: 'cloth', count: 1 },
        group: 'material',
      },
      {
        id: 'lost',
        name: 'L',
        station: 'hand',
        blueprint: true,
        time: 1,
        inputs: [{ item: 'cloth', count: 1 }],
        output: { item: 'cloth', count: 1 },
        group: 'material',
      },
    ];
    expect(messages(files)).toEqual([
      'items/a.json [3].blueprint: recipe "plain" doesn\'t need a blueprint',
      'items/a.json [3].category: a blueprint item has category "blueprint"',
      'recipes/a.json [2].blueprint: no blueprint item teaches "lost"',
      'skills/a.json [1].tier: tier 3 in fighter has no tier 2 below it',
    ]);
  });
});
