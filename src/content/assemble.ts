import { Registry } from './registry';
import type {
  TileDef,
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
  /** Each map's own balance (B52): sections merged over `balance` when it's played (null: off there). */
  overlays: Record<string, MapBalance>;
}

/** What a map changes in the balance (B52): the top-level keys of each section it names, or null to turn the section off. */
export type MapBalance = { [K in keyof Balance]?: Partial<NonNullable<Balance[K]>> | null };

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

/**
 * Every tile of a map (B31): the hand-placed tiles, then a tile for each layout cell they don't take
 * (row by row), named `<kit>-<col>-<row>`. Layout cells that aren't in the legend ("-" and anything
 * unknown) are left out; the map checks report the gaps.
 */
export function mapTiles(def: MapDef): TileDef[] {
  const taken = new Set(def.tiles.map((t) => `${t.col},${t.row}`));
  const out: TileDef[] = [...def.tiles];
  def.layout.forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const kit = def.legend[ch];
      if (!kit || taken.has(`${col},${row}`)) return;
      out.push({ id: `${kit}-${col}-${row}`, col, row, kit, props: [] });
    });
  });
  return out;
}
