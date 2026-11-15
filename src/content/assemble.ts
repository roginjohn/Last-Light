import { Registry } from './registry';
import type {
  Balance,
  Base,
  Item,
  Lootable,
  LootTable,
  MapDef,
  Night,
  Perk,
  Recipe,
  Site,
  SpawnGroup,
  Structure,
  Tech,
  Weapon,
  Zombie,
} from './schemas';

/** All game content, validated and indexed. */
export interface Content {
  items: Registry<Item>;
  weapons: Registry<Weapon>;
  zombies: Registry<Zombie>;
  loot: Registry<LootTable>;
  spawns: Registry<SpawnGroup>;
  bases: Registry<Base>;
  nights: Registry<Night>;
  lootables: Registry<Lootable>;
  sites: Registry<Site>;
  structures: Registry<Structure>;
  recipes: Registry<Recipe>;
  tech: Registry<Tech>;
  skills: Registry<Perk>;
  maps: Registry<MapDef>;
  balance: Balance;
}

/** Validated content as plain JSON (defaults filled in): what the build hands the game. */
export interface ContentData {
  entries: { [K in Exclude<keyof Content, 'balance'>]: Content[K] extends Registry<infer T> ? T[] : never };
  balance: Balance;
}

/** Builds the registries from validated data. Runs at startup; no schemas or checks are needed here. */
export function assembleContent(data: ContentData): Content {
  const e = data.entries;
  return {
    items: new Registry('items', e.items),
    weapons: new Registry('weapons', e.weapons),
    zombies: new Registry('zombies', e.zombies),
    loot: new Registry('loot', e.loot),
    spawns: new Registry('spawns', e.spawns),
    bases: new Registry('bases', e.bases),
    nights: new Registry('nights', e.nights),
    lootables: new Registry('lootables', e.lootables),
    sites: new Registry('sites', e.sites),
    structures: new Registry('structures', e.structures),
    recipes: new Registry('recipes', e.recipes),
    tech: new Registry('tech', e.tech),
    skills: new Registry('skills', e.skills),
    maps: new Registry('maps', e.maps),
    balance: data.balance,
  };
}
