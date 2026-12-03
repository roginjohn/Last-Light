/**
 * The tide graph (B47, GAME_PLAN §15.2, mockup 29): a tide is one abstract entity walking a graph of
 * the map's tiles. Every tile with dry ground has a node (the dry spot nearest its middle, a road
 * preferred); neighbouring tiles (eight ways) are joined where the straight way between them stays
 * shallower than `maxDepth`, so rivers, lakes and the sea stop a tide. Roads are cheaper to walk.
 * Bridges are the only way over the river: each is a pair of nodes at its ends joined by an edge
 * named for it, which a blown bridge takes away. Pure: the sim and the tests build it from a map.
 */

/** What the graph reads of the map: its grid, the water depth with no piers (bridges are edges here), and the way to the nearest road. */
export interface GraphMap {
  origin: { x: number; z: number };
  cols: number;
  rows: number;
  tileSize: number;
  depth(x: number, z: number): number;
  road(x: number, z: number): number;
}

export interface GraphBridge {
  id: string;
  x: number;
  z: number;
  len: number;
  axis: 'x' | 'z';
}

interface TideNode {
  x: number;
  z: number;
  col: number;
  row: number;
  /** The bridge this node is an end of, or null. */
  bridge: string | null;
}

interface TideEdge {
  a: number;
  b: number;
  cost: number;
  /** The bridge this edge crosses, or null. */
  bridge: string | null;
}

export interface TideGraph {
  nodes: TideNode[];
  edges: TideEdge[];
  /** Edge indices at each node. */
  adj: number[][];
}

export interface GraphRules {
  maxDepth: number;
  road: number;
  roadCost: number;
}

/** Candidate spots per tile side when placing a node. */
const GRID = 7;
/** Metres between samples along an edge. */
const STEP = 2;
/** Bridge-end nodes stand this far past the deck. */
const END = 3;

/** Builds the graph for a map and its bridges. */
export function buildTideGraph(m: GraphMap, bridges: readonly GraphBridge[], rules: GraphRules): TideGraph {
  const nodes: TideNode[] = [];
  const edges: TideEdge[] = [];
  const at = new Map<number, number>(); // tile cell → its node
  const dry = (x: number, z: number) => m.depth(x, z) < rules.maxDepth;
  const s = m.tileSize;
  for (let row = 0; row < m.rows; row++)
    for (let col = 0; col < m.cols; col++) {
      const x0 = m.origin.x + col * s,
        z0 = m.origin.z + row * s;
      const cx = x0 + s / 2,
        cz = z0 + s / 2;
      let best: { x: number; z: number } | null = null,
        score = Infinity;
      for (let i = 0; i < GRID; i++)
        for (let j = 0; j < GRID; j++) {
          const x = x0 + (s * (i + 0.5)) / GRID,
            z = z0 + (s * (j + 0.5)) / GRID;
          if (!dry(x, z) || !dry(x + 3, z) || !dry(x - 3, z) || !dry(x, z + 3) || !dry(x, z - 3)) continue;
          const sc = Math.hypot(x - cx, z - cz) - (m.road(x, z) < rules.road ? s / 4 : 0);
          if (sc < score) [best, score] = [{ x, z }, sc];
        }
      if (!best) continue;
      at.set(row * m.cols + col, nodes.length);
      nodes.push({ ...best, col, row, bridge: null });
    }

  const adj: number[][] = nodes.map(() => []);
  const link = (a: number, b: number, bridge: string | null) => {
    const na = nodes[a]!,
      nb = nodes[b]!;
    const len = Math.hypot(nb.x - na.x, nb.z - na.z);
    const n = Math.max(1, Math.ceil(len / STEP));
    let roads = 0;
    for (let k = 0; k <= n; k++) {
      const x = na.x + ((nb.x - na.x) * k) / n,
        z = na.z + ((nb.z - na.z) * k) / n;
      if (!bridge && !dry(x, z)) return;
      if (m.road(x, z) < rules.road) roads++;
    }
    const cost = len * (roads / (n + 1) >= 0.7 ? rules.roadCost : 1);
    adj[a]!.push(edges.length);
    adj[b]!.push(edges.length);
    edges.push({ a, b, cost, bridge });
  };
  for (const [cell, a] of at) {
    const col = cell % m.cols,
      row = Math.floor(cell / m.cols);
    for (const [dc, dr] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const c = col + dc,
        r = row + dr;
      if (c < 0 || c >= m.cols || r >= m.rows) continue;
      const b = at.get(r * m.cols + c);
      if (b !== undefined) link(a, b, null);
    }
  }

  // Bridges: a node at each end, the crossing between them, and each end joined to the tile nodes around it.
  for (const br of bridges) {
    const half = br.len / 2 + END;
    const ends = [-1, 1].map((k) => {
      const x = br.axis === 'x' ? br.x + k * half : br.x,
        z = br.axis === 'z' ? br.z + k * half : br.z;
      const col = Math.floor((x - m.origin.x) / s),
        row = Math.floor((z - m.origin.z) / s);
      nodes.push({ x, z, col, row, bridge: br.id });
      adj.push([]);
      return nodes.length - 1;
    });
    link(ends[0]!, ends[1]!, br.id);
    for (const e of ends) {
      const { col, row } = nodes[e]!;
      for (let r = row - 1; r <= row + 1; r++)
        for (let c = col - 1; c <= col + 1; c++) {
          const b = c >= 0 && c < m.cols && r >= 0 ? at.get(r * m.cols + c) : undefined;
          if (b !== undefined) link(e, b, null);
        }
    }
  }
  return { nodes, edges, adj };
}

/** The node nearest (x, z) that has a way on (an edge), or -1. */
export function nearestNode(g: TideGraph, x: number, z: number): number {
  let best = -1,
    d = Infinity;
  g.nodes.forEach((n, i) => {
    const dn = Math.hypot(n.x - x, n.z - z);
    if (dn < d && g.adj[i]!.length) [best, d] = [i, dn];
  });
  return best;
}

/** Cost to every node from `from` (Infinity where it can't go), and the way back. Blown bridges are gone. */
export function walk(g: TideGraph, from: number, blown: ReadonlySet<string>): { cost: Float64Array; prev: Int32Array } {
  const n = g.nodes.length;
  const cost = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  if (from < 0 || from >= n) return { cost, prev };
  cost[from] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && cost[i]! < Infinity && (u < 0 || cost[i]! < cost[u]!)) u = i;
    if (u < 0) break;
    done[u] = 1;
    for (const ei of g.adj[u]!) {
      const e = g.edges[ei]!;
      if (e.bridge && blown.has(e.bridge)) continue;
      const v = e.a === u ? e.b : e.a;
      const c = cost[u]! + e.cost;
      if (c < cost[v]!) [cost[v], prev[v]] = [c, u];
    }
  }
  return { cost, prev };
}

/** The nodes from `from` to `to` (both included), or null if blown bridges and water cut the way. */
export function pathTo(g: TideGraph, from: number, to: number, blown: ReadonlySet<string>): number[] | null {
  const { cost, prev } = walk(g, from, blown);
  if (to < 0 || !(cost[to]! < Infinity)) return null;
  const out = [to];
  while (out[0] !== from) out.unshift(prev[out[0]!]!);
  return out;
}

/** The node a tide at `from` can reach that is nearest (x, z): the bank, when a river is in the way. */
export function closestReachable(g: TideGraph, from: number, x: number, z: number, blown: ReadonlySet<string>): number {
  const { cost } = walk(g, from, blown);
  let best = -1,
    d = Infinity;
  g.nodes.forEach((n, i) => {
    if (!(cost[i]! < Infinity)) return;
    const dn = Math.hypot(n.x - x, n.z - z);
    if (dn < d) [best, d] = [i, dn];
  });
  return best;
}
