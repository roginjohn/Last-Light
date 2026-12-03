import type { Content } from '../../content';
import type { Rng } from '../../core/rng';
import { closestReachable, pathTo, walk, type TideGraph } from './graph';

type Rules = NonNullable<Content['balance']['tides']>;

/** What turns a tide (GAME_PLAN §15.2): a lure set down or rigged, or a vehicle's horn. */
export type LureKind = 'firework' | 'radio' | 'pile' | 'alarm' | 'horn';

export interface Lure {
  /** Rising: a newer lure turns a tide already walking to an older one. */
  serial: number;
  kind: LureKind;
  x: number;
  z: number;
  /** Tide-clock second it falls quiet. */
  until: number;
  pull: number;
}

export interface Goal {
  kind: 'lure' | 'glow' | 'home' | 'wander';
  x: number;
  z: number;
  /** The node it walks to: the nearest it can reach (the bank, when the river's in the way). */
  node: number;
  /** The lure's serial (lures only), else -1. */
  lure: number;
}

export interface Tide {
  id: number;
  x: number;
  z: number;
  /** Zombies in it; 0 while it's gone (wiped out, or spent on home). */
  size: number;
  /** The node it last stood on, and the nodes still ahead (the first is the one it walks to now). */
  from: number;
  path: number[];
  goal: Goal | null;
  /** Seconds left milling where it got to. */
  linger: number;
  spotted: boolean;
  /** The day it went (it forms again `reform` days later), or 0. */
  gone: number;
  /** At home: tonight's horde (warned once it camped by day; `planned` once dusk set the night on it). */
  camped: boolean;
  warned: boolean;
  planned: boolean;
  /** Its zombies while Rook is near. */
  members: number[];
  refill: number;
}

/** What steering and walking read: the graph, what's blown, the lures, home, the clock. */
export interface TideWorld {
  rules: Rules;
  g: TideGraph;
  blown: Set<string>;
  lures: Lure[];
  home: { x: number; z: number };
  homeNode: number;
  /** Metres a second along the graph. */
  speed: number;
  rng: Rng;
  /** The tide clock (seconds). */
  now(): number;
  day(): number;
  /** Whether lit zones draw tides now (dusk and night). */
  lampsOn(): boolean;
  /** Whether a tide on this node could walk home (no river between: home across a blown bridge doesn't count). */
  homeward(node: number): boolean;
  /** Middles of the lit grid zones. */
  litZones(): readonly { x: number; z: number }[];
  /** A tide reached a node: its tile is swept of day roamers. */
  swept(node: number): void;
  turned(t: Tide, kind: LureKind | 'glow'): void;
}

export const newTide = (id: number): Tide => ({
  id,
  x: 0,
  z: 0,
  size: 0,
  from: -1,
  path: [],
  goal: null,
  linger: 0,
  spotted: false,
  gone: 0,
  camped: false,
  warned: false,
  planned: false,
  members: [],
  refill: 0,
});

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** A new tide at a seeded node it can walk home from, far from home and from Rook. */
export function form(w: TideWorld, t: Tide, rook: { x: number; z: number }, away: number): void {
  const { cost } = walk(w.g, w.homeNode, new Set());
  const open = w.g.nodes
    .map((n, i) => ({ n, i }))
    .filter(({ n, i }) => cost[i]! < Infinity && !n.bridge && dist(n, w.home) >= w.rules.minFromHome && dist(n, rook) >= away);
  if (!open.length) return;
  const { n, i } = w.rng.pick(open);
  Object.assign(t, newTide(t.id), { x: n.x, z: n.z, from: i, size: w.rng.int(w.rules.size[0], w.rules.size[1]) });
}

/** The node it walks on from: the one it last stood on, or the one ahead if that's nearer. */
const startOf = (w: TideWorld, t: Tide): number => {
  const ahead = t.path[0];
  if (ahead === undefined || t.from < 0) return ahead ?? t.from;
  return dist(t, w.g.nodes[ahead]!) < dist(t, w.g.nodes[t.from]!) ? ahead : t.from;
};

/** Sets where it's going and the way there (the nearest reachable node to the spot). */
export function aim(w: TideWorld, t: Tide, kind: Goal['kind'], x: number, z: number, lure = -1): void {
  const start = startOf(w, t);
  const node = closestReachable(w.g, start, x, z, w.blown);
  const path = node >= 0 ? pathTo(w.g, start, node, w.blown) : null;
  t.goal = { kind, x, z, node, lure };
  t.path = path ?? [];
  t.linger = 0;
}

/** Where it goes when nothing calls it: home now and then, else a node well across the map. */
function wander(w: TideWorld, t: Tide): void {
  if (w.rng.next() < w.rules.homeChance) return aim(w, t, 'home', w.home.x, w.home.z);
  const far = w.g.nodes.filter((n) => !n.bridge && dist(n, t) >= w.rules.minFromHome / 2);
  const n = far.length ? w.rng.pick(far) : w.g.nodes[w.homeNode]!;
  aim(w, t, 'wander', n.x, n.z);
}

/**
 * What a tide walks toward now (GAME_PLAN §15.2): the newest lure within its pull, else (at dusk
 * and night) a lit zone within `glow`, else home or across the map. A camped tide set on tonight
 * goes nowhere; any other at home leaves for a lure.
 */
export function steer(w: TideWorld, t: Tide): void {
  if (t.planned) return;
  let lure: Lure | null = null;
  for (const l of w.lures) if (l.until > w.now() && dist(l, t) <= l.pull && (!lure || l.serial > lure.serial)) lure = l;
  if (lure && !(t.goal?.kind === 'lure' && t.goal.lure >= lure.serial)) {
    t.camped = t.warned = false;
    aim(w, t, 'lure', lure.x, lure.z, lure.serial);
    w.turned(t, lure.kind);
    return;
  }
  if (t.camped || t.goal?.kind === 'lure') return;
  if (w.lampsOn()) {
    let zone: { x: number; z: number } | null = null;
    for (const z of w.litZones()) if (dist(z, t) <= w.rules.glow && (!zone || dist(z, t) < dist(zone, t))) zone = z;
    if (zone && !(t.goal?.kind === 'glow' && t.goal.x === zone.x && t.goal.z === zone.z)) {
      aim(w, t, 'glow', zone.x, zone.z);
      w.turned(t, 'glow');
      return;
    }
  } else if (t.goal?.kind === 'glow') t.goal = null;
  if (!t.goal && t.linger <= 0) wander(w, t);
}

/**
 * Walks it `dt` seconds along its path. At the end it mills a while (`linger`), then its goal is
 * spent (a lit zone holds it while the lights are on). Returns true when it has come home.
 */
export function advance(w: TideWorld, t: Tide, dt: number): boolean {
  if (t.camped) return false;
  if (dist(t, w.home) <= w.rules.home.reach && t.goal?.kind !== 'lure' && w.homeward(t.from)) return true;
  if (t.linger > 0) {
    if ((t.linger -= dt) <= 0 && t.goal?.kind !== 'glow') t.goal = null;
    return false;
  }
  let left = w.speed * dt;
  while (left > 0 && t.path.length) {
    const n = w.g.nodes[t.path[0]!]!;
    const d = dist(t, n);
    if (d > left) {
      t.x += ((n.x - t.x) / d) * left;
      t.z += ((n.z - t.z) / d) * left;
      return false;
    }
    [t.x, t.z] = [n.x, n.z];
    left -= d;
    t.from = t.path.shift()!;
    w.swept(t.from);
  }
  if (!t.path.length && t.goal) t.linger = w.rules.linger; // there (or as near as it gets: home across a blown bridge)
  return false;
}

/** Metres it still has to walk to its goal. */
export function pathLeft(w: TideWorld, t: Tide): number {
  let d = 0,
    p: { x: number; z: number } = t;
  for (const i of t.path) {
    const n = w.g.nodes[i]!;
    d += dist(p, n);
    p = n;
  }
  return d;
}
