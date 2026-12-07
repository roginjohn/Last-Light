import * as v from 'valibot';

/**
 * The open world (B22, BUILD_PLAN §5.5): a map is a grid of square tiles. Each tile is assembled
 * from a kit (its seeded scatter and grass) and its own hand-placed props; roads and the terrain's
 * height belong to the map, so they run across tile edges without seams.
 */

const Id = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ids are lowercase-kebab, e.g. "street-east"'));
const Positive = v.pipe(v.number(), v.gtValue(0));
const NonNegative = v.pipe(v.number(), v.minValue(0));
const Index = v.pipe(v.number(), v.integer(), v.minValue(0));
const Point = v.strictObject({ x: v.number(), z: v.number() });

/** Props a tile can place by hand; `render/world/kitProps.ts` builds each with the game's builders. */
const PROP_KINDS = [
  'house',
  'shop',
  'fence',
  'power-line',
  'car',
  'crate',
  'barrel',
  'tire',
  'trash',
  'debris',
  'sandbags',
  'lamp-post',
  'slab',
  'pine',
  'broadleaf',
  'dead-tree',
  'bush',
  'rock',
  'rain-tank',
  'woodpile',
  'gas-canopy',
  'road-sign',
  'clinic',
  'barn',
  'hay-bale',
  'tent',
  'picnic-table',
  'fire-pit',
  'relay-mast',
  'transformer',
  'water-tower',
  'reeds',
  'lighthouse',
  'wreck',
  'container',
  'site',
  'slipway',
  'boat-shed',
  'mailbox',
  'garden-bed',
  'shed',
  'utility-van',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];
/** Props a kit may scatter (nature only: scattered props never block a road, see the validators). */
const SCATTER_KINDS = ['pine', 'broadleaf', 'dead-tree', 'bush', 'rock', 'debris', 'tire', 'reeds'] as const;

/** Builder options: colours, sizes and flags, passed through to the builder as they are. */
const PropOptions = v.record(v.string(), v.union([v.number(), v.string(), v.boolean(), v.array(v.union([v.number(), v.string()]))]));

const PropSchema = v.strictObject({
  kind: v.picklist(PROP_KINDS),
  /** Anchor in world metres: it must lie inside the prop's tile (the tile owns, builds and streams it). */
  x: v.number(),
  z: v.number(),
  /** Yaw in radians. */
  rot: v.optional(v.number(), 0),
  scale: v.optional(Positive, 1),
  o: v.optional(PropOptions, {}),
});
export type Prop = v.InferOutput<typeof PropSchema>;

const ScatterSchema = v.strictObject({
  /** What to scatter, picked by weight. */
  kinds: v.pipe(v.array(v.strictObject({ kind: v.picklist(SCATTER_KINDS), weight: Positive })), v.minLength(1)),
  /** Least distance between two scattered props (Poisson disc), metres. */
  spacing: Positive,
  /** Most props this rule places in one tile. */
  max: Index,
  /** Tile-local area [x0, z0, x1, z1] from the tile's north-west corner; the whole tile by default. */
  area: v.optional(v.tuple([NonNegative, NonNegative, Positive, Positive])),
  scale: v.optional(v.tuple([Positive, Positive]), [0.9, 1.3]),
  /** Metres kept free on each side of a road. */
  roadMargin: v.optional(NonNegative, 2),
  /** Only in the water (B33: reeds in the marsh) rather than only out of it. */
  wet: v.optional(v.boolean(), false),
});

/**
 * A prop a kit places in every tile made from it (B31), in tile-local metres from the tile's
 * north-west corner. A prop that would land on a road, in water or on ground kept clear is left
 * out of that tile, so one kit fits tiles with or without a road through them.
 */
const KitPropSchema = v.strictObject({
  ...PropSchema.entries,
  /** 0..1: the share of tiles that get it (seeded per tile), so tiles of one kit differ. */
  chance: v.optional(v.pipe(v.number(), v.gtValue(0), v.maxValue(1)), 1),
  /** Stands in water (B33: wrecks, flooded houses): kept only where there's water, not dropped for it. */
  wet: v.optional(v.boolean(), false),
  /** Something to search at it: a lootable kind, offset from the prop's anchor in the prop's own frame. */
  loot: v.optional(v.strictObject({ kind: Id, dx: v.optional(v.number(), 0), dz: v.optional(v.number(), 0) })),
});
export type KitProp = v.InferOutput<typeof KitPropSchema>;

const KitSchema = v.strictObject({
  id: Id,
  /** What the place is called (the map screen and the editor show it). */
  name: v.optional(v.string()),
  /** Grass tufts per 100 m² at full grass density (the quality tier scales it). */
  grass: NonNegative,
  /** The ground's look: meadow, or paved city blocks and quays (B52, Harbor City). */
  ground: v.optional(v.picklist(['grass', 'paved']), 'grass'),
  /**
   * What stands along the map's edge where a tile of this kit meets it (B64): fallen trees, a farm
   * fence or a quarantine fence. Unset: a quarantine fence on paved kits, fallen trees elsewhere.
   */
  edge: v.optional(v.picklist(['trees', 'fence', 'quarantine'])),
  scatter: v.optional(v.array(ScatterSchema), []),
  /** Hand-dressed props in tile-local metres (B31). */
  props: v.optional(v.array(KitPropSchema), []),
});

const TileSchema = v.strictObject({
  id: Id,
  col: Index,
  row: Index,
  kit: Id,
  props: v.optional(v.array(PropSchema), []),
});
export type TileDef = v.InferOutput<typeof TileSchema>;

const StraightRoadSchema = v.strictObject({
  /** Centre of the road. */
  x: v.number(),
  z: v.number(),
  len: Positive,
  width: Positive,
  /** The direction it runs. */
  axis: v.picklist(['x', 'z']),
});
/**
 * A road that follows a path (B64): its centre line through these points, each corner rounded to
 * `radius` metres (less where the legs are too short for it).
 */
const PathRoadSchema = v.strictObject({
  path: v.pipe(v.array(Point), v.minLength(2)),
  radius: v.optional(NonNegative, 0),
  width: Positive,
});
const RoadSchema = v.union([StraightRoadSchema, PathRoadSchema]);
export type StraightRoad = v.InferOutput<typeof StraightRoadSchema>;

/**
 * Water bodies (B26, GAME_PLAN §4.3): each has its own surface level, and the ground is carved below
 * it, so the depth anywhere is the surface minus the drawn ground. Banks slope down to the shore
 * over `bank` metres.
 */
const LakeSchema = v.strictObject({
  id: Id,
  name: v.string(),
  x: v.number(),
  z: v.number(),
  /** Half-axes of the ellipse, metres. */
  rx: Positive,
  rz: Positive,
  /** Turn of the ellipse, degrees. */
  rot: v.optional(v.number(), 0),
  /** Water surface height. */
  level: v.number(),
  /** Depth at the middle, metres. */
  depth: Positive,
  /** 0..0.4: how much the shore wobbles in and out. */
  wobble: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(0.4)), 0.12),
  /** Round islands (B33): dry ground inside the lake, banks sloping up to it. */
  islands: v.optional(v.array(v.strictObject({ x: v.number(), z: v.number(), r: Positive })), []),
});
const Polygon = v.pipe(v.array(Point), v.minLength(3));
/**
 * Water over an area (B33): the sea, a marsh, a flooded town. The ground inside the outline is
 * carved below `level`, deepening from the shore over `shelf` metres to `depth`; islands are holes
 * of dry ground. `access` is how a player is meant to reach it (the world checks hold the map to it).
 */
const RegionSchema = v.strictObject({
  id: Id,
  name: v.string(),
  kind: v.picklist(['sea', 'marsh', 'flood']),
  points: Polygon,
  level: v.number(),
  depth: Positive,
  shelf: Positive,
  access: v.picklist(['wade', 'swim', 'boat']),
  islands: v.optional(v.array(v.strictObject({ id: Id, name: v.string(), points: Polygon })), []),
});
export type RegionDef = v.InferOutput<typeof RegionSchema>;
const RiverSchema = v.strictObject({
  id: Id,
  name: v.string(),
  /** Centre line, upstream to downstream (two points or more). */
  points: v.pipe(v.array(Point), v.minLength(2)),
  width: Positive,
  level: v.number(),
  depth: Positive,
  /** Shallow crossings: within `length / 2` of the point the river is only `depth` deep. */
  fords: v.optional(v.array(v.strictObject({ x: v.number(), z: v.number(), length: Positive, depth: Positive })), []),
});
/** A pier (B27): a deck you walk on over the water (fishing is better from its end). Along `axis`, centred on (x, z). */
const PierSchema = v.strictObject({
  id: Id,
  x: v.number(),
  z: v.number(),
  len: Positive,
  width: Positive,
  axis: v.picklist(['x', 'z']),
  /** Height of the deck's top. */
  deck: v.number(),
});
export type PierDef = v.InferOutput<typeof PierSchema>;
const WaterSchema = v.strictObject({
  bank: Positive,
  piers: v.optional(v.array(PierSchema), []),
  lakes: v.optional(v.array(LakeSchema), []),
  rivers: v.optional(v.array(RiverSchema), []),
  regions: v.optional(v.array(RegionSchema), []),
});
export type WaterDef = v.InferOutput<typeof WaterSchema>;

/** A far-seen landmark (B31): it guides the player, and the map screen names it (B32). */
const LandmarkSchema = v.strictObject({
  id: Id,
  name: v.string(),
  /** mast: a relay mast (the campaign's objectives); tower: a water tower; sign: a tall roadside sign; light: a lighthouse (B33). */
  kind: v.picklist(['mast', 'tower', 'sign', 'light']),
  x: v.number(),
  z: v.number(),
});

/**
 * Danger rings (B31, GAME_PLAN §4.1): loot gets better and zombies more common the further a place is
 * from home. A ring holds every point within `r` metres of home and outside the ring before it.
 */
const RingSchema = v.strictObject({
  r: Positive,
  /** Loot amount: more and bigger finds (1 = as the tables say). */
  loot: Positive,
  /** Roaming zombies per tile by day. */
  roamers: Index,
  /** Share of roamers that are runners rather than walkers. */
  runners: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 0),
  /** Share of roamers that are Crawlers hiding in the grass (B45). */
  crawlers: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 0),
  /** Share of roamers that are Screamers (B52: Harbor City's signature). */
  screamers: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(1)), 0),
});

/** A stair down from a deck's side (B52): it runs straight out from the side, falling to the ground over `len`. */
const StairSchema = v.strictObject({
  /** The deck side it leaves from: n (−z), s (+z), e (+x), w (−x). */
  side: v.picklist(['n', 's', 'e', 'w']),
  /** Where along that side its centre is, metres from the side's middle. */
  at: v.optional(v.number(), 0),
  /** How far it runs out, metres. */
  len: Positive,
  width: v.optional(Positive, 3),
});

/**
 * A raised walkable deck (B52, GAME_PLAN §17 Harbor City verticality): a rooftop, a garage's top
 * level or a building's upper floor, axis-aligned. Its edge walls are the building's walls from below
 * and a parapet from above, open only where its stairs leave. Bodies on it stand at its height.
 */
const DeckSchema = v.strictObject({
  id: Id,
  /** roof: a block's flat roof; garage: a parking deck; floor: an upper floor with a roof over it (cut away inside). */
  kind: v.optional(v.picklist(['roof', 'garage', 'floor']), 'roof'),
  x: v.number(),
  z: v.number(),
  w: Positive,
  d: Positive,
  /** Height above the ground at its centre, metres. */
  h: v.pipe(v.number(), v.minValue(2)),
  stairs: v.optional(v.array(StairSchema), []),
});
export type DeckDef = v.InferOutput<typeof DeckSchema>;

/** A zipline (B52, GAME_PLAN §4.4): one way, from a high point to a lower one (hold E at its top). */
const ZiplineSchema = v.strictObject({ id: Id, from: Point, to: Point });
export type ZiplineDef = v.InferOutput<typeof ZiplineSchema>;

export const MapSchema = v.strictObject({
  id: Id,
  /** What the map is called (New game's map choice, the map screen; B52). */
  name: v.optional(v.string()),
  /** One line about it for New game's map choice (B52). */
  blurb: v.optional(v.string()),
  /** Seeds every tile's variation (scatter, model details): the same map always looks the same. */
  seed: v.string(),
  /** Tile edge, metres. */
  tileSize: Positive,
  /** North-west corner of tile (0, 0). Columns run along +x, rows along +z. */
  origin: Point,
  cols: v.pipe(Index, v.minValue(1)),
  rows: v.pipe(Index, v.minValue(1)),
  /** The tile with Rook's home in it. */
  home: Id,
  /** Height samples per tile edge (the heightmap is `heightmap × heightmap`, shared along tile edges). */
  heightmap: v.pipe(Index, v.minValue(2), v.maxValue(129)),
  height: v.strictObject({
    /** Peak-to-peak height of the rolling ground, metres. */
    amplitude: NonNegative,
    /** Noise frequency, per metre. */
    frequency: Positive,
    /** Ground eases from flat to rolling over this many metres beside roads and flat areas. */
    blend: Positive,
    /** Flat discs (yards, the base). */
    flats: v.optional(v.array(v.strictObject({ x: v.number(), z: v.number(), r: Positive })), []),
  }),
  roads: v.optional(v.array(RoadSchema), []),
  water: v.optional(WaterSchema, { bank: 4, piers: [], lakes: [], rivers: [], regions: [] }),
  kits: v.pipe(v.array(KitSchema), v.minLength(1)),
  /** Hand-placed tiles (ids, props of their own); they take their cells before the layout fills the rest. */
  tiles: v.pipe(v.array(TileSchema), v.minLength(1)),
  /**
   * The rest of the grid (B31): one string per row, one character per column, each a key of
   * `legend` (the kit for that cell); "-" leaves a cell to `tiles`. Layout tiles are named
   * `<kit>-<col>-<row>`.
   */
  layout: v.optional(v.array(v.string()), []),
  legend: v.optional(v.record(v.pipe(v.string(), v.length(1)), Id), {}),
  landmarks: v.optional(v.array(LandmarkSchema), []),
  /** Inner ring first; past the last ring, the last ring's numbers hold. */
  danger: v.optional(v.array(RingSchema), []),
  /** Raised decks: rooftops, parking decks, upper floors (B52). */
  decks: v.optional(v.array(DeckSchema), []),
  ziplines: v.optional(v.array(ZiplineSchema), []),
});
export type MapDef = v.InferOutput<typeof MapSchema>;

/** World streaming and the world checks (B22). */
export const WorldBalanceSchema = v.strictObject({
  /** The map played. */
  map: Id,
  /** The night setup defended on it (its base and spawn points, B52): each map has its own. */
  night: v.optional(Id, 'first-night'),
  /** Riding a zipline (B52): how near its top E reaches, how long to hold, metres a second. */
  zipline: v.optional(v.strictObject({ reach: Positive, hold: NonNegative, speed: Positive }), { reach: 1.6, hold: 0.3, speed: 11 }),
  /** Tiles within this many tiles of the camera's are loaded (Chebyshev distance: 1 = a 3×3 ring). */
  loadRadius: v.pipe(v.number(), v.integer(), v.minValue(1)),
  /** Tiles this far away or more are disposed (more than loadRadius, so a tile on the edge doesn't flicker). */
  unloadRadius: v.pipe(v.number(), v.integer(), v.minValue(2)),
  checks: v.strictObject({
    /** How far a prop's footprint may reach past its tile, metres. */
    overhang: NonNegative,
    /** A road keeps at least this wide a free lane along its whole length, metres. */
    roadLane: Positive,
    /** Walker radius for the reachability check (Rook is about 0.35 m). */
    agent: Positive,
    /** Sites, spawn points and home must have open ground within this distance. */
    reach: Positive,
  }),
});

/**
 * A map's balance (B52, ADR 0057): what differs on it from the base balance (Pinewood's). Each key is
 * a balance section; its value replaces those top-level keys of the section (the rest stays), and
 * `null` turns an optional section off on that map (a feature without its section stays out).
 */
export const OverlaySchema = v.strictObject({
  /** The map it's for. */
  map: Id,
  balance: v.record(v.string(), v.nullable(v.record(v.string(), v.unknown()))),
});
export type Overlay = v.InferOutput<typeof OverlaySchema>;
