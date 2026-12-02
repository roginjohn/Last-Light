import * as v from 'valibot';

/**
 * Scavenging content (B14, GAME_PLAN §9): what can be looted or gathered, and where it is.
 * Kept apart from `index.ts` so each schema file stays readable.
 */

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "scrap-metal"'));
const Name = v.pipe(v.string(), v.minLength(1), v.maxLength(40));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Positive = v.pipe(v.number(), v.gtValue(0));
const Count = v.pipe(v.number(), v.integer(), v.minValue(1));

/** Tool tiers (GAME_PLAN §9): what an item counts as for gathering. Fists need no tool (brush, trash, houses). */
export const TOOLS = ['crowbar', 'axe', 'pickaxe', 'wrench', 'rod', 'spear'] as const;

/** Gather-node visuals (the street's own builders) and what's left once a node is spent. */
const NODE_MODELS = ['pine', 'broadleaf', 'dead-tree', 'bush', 'rock', 'mud'] as const;

/**
 * A kind of thing Rook can loot or gather, held with the interact key:
 * - `container`: opened once (fixed items the first time, then a loot roll); Rook takes what fits
 *   and the rest stays for later; once empty it restocks after `restock` seconds
 * - `node` (trees, rocks, brush): every completed hold gathers one roll into the backpack; after
 *   `uses` gathers it's spent and grows back after `restock` seconds
 */
export const LootableSchema = v.pipe(
  v.strictObject({
    id: Id,
    name: Name,
    /** The verb on the prompt, e.g. "Search", "Chop". */
    verb: v.pipe(v.string(), v.minLength(1), v.maxLength(16)),
    type: v.picklist(['container', 'node']),
    /** Tool Rook must carry (anywhere: hands, belt or backpack). Omitted = fists. */
    tool: v.optional(v.picklist(TOOLS)),
    /** Loot table rolled on opening (containers) or on every gather (nodes). */
    loot: Id,
    /** Seconds the interact key is held to open or gather once. */
    hold: Positive,
    /** Noise radius while working, metres (zombies hear it). */
    noise: NonNegative,
    /** Seconds until an emptied container restocks or a spent node grows back (one day ≈ 810 s). */
    restock: Positive,
    /** Gathers before a node is spent (nodes only). */
    uses: v.optional(Count),
  }),
  v.check((l) => (l.type === 'node') === (l.uses !== undefined), 'nodes set "uses"; containers don’t'),
);

/** Where lootables are in one area: the street (B14); map areas from B31. */
export const SiteSchema = v.strictObject({
  id: Id,
  lootables: v.pipe(
    v.array(
      v.strictObject({
        kind: Id,
        x: v.number(),
        z: v.number(),
        /** Nodes: which street builder draws it, and its scale. */
        model: v.optional(v.picklist(NODE_MODELS)),
        scale: v.optional(Positive),
        /** Containers: items found the first time it's opened, on top of the roll (tools to find). */
        fixed: v.optional(v.array(v.strictObject({ item: Id, count: Count })), []),
      }),
    ),
    v.minLength(1),
  ),
});

/** Scavenging rules (balance/scavenge.json). */
export const ScavengeBalanceSchema = v.strictObject({
  /** The site the street uses. */
  site: Id,
  /** Rook acts on the nearest lootable within this distance of it, metres. */
  reach: Positive,
  /** Seconds between noise pulses while working. */
  noiseEvery: Positive,
  /** Scarcity near home (GAME_PLAN §9): within `radius` metres of home, rolls and counts are scaled by `amount`. */
  nearHome: v.strictObject({ radius: NonNegative, amount: v.pipe(v.number(), v.gtValue(0), v.maxValue(1)) }),
});

export type Lootable = v.InferOutput<typeof LootableSchema>;
export type Site = v.InferOutput<typeof SiteSchema>;
