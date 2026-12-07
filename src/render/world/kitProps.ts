import * as THREE from 'three';
import {
  barrel,
  broadleaf,
  bush,
  car,
  crate,
  deadTree,
  debris,
  enterableHouse,
  house,
  lampPost,
  PALETTE,
  pine,
  powerPole,
  rainTank,
  woodpile,
  gasCanopy,
  roadSign,
  clinic,
  barn,
  hayBale,
  tent,
  picnicTable,
  firePit,
  relayMast,
  transformer,
  waterTower,
  reeds,
  lighthouse,
  wreck,
  container,
  siteBuilding,
  slipway,
  boatShed,
  mailbox,
  gardenBed,
  shed,
  utilityVan,
  rock,
  sandbags,
  shop,
  slab,
  tire,
  trash,
  wires,
  woodFence,
  type BuildKit,
  type WindowState,
} from '../../assets';
import type { PropKind } from '../../content/schemas';
import { planOf } from '../../core/siteLayout';
import type { Placed } from '../../world';

type Opts = Placed['o'];
const num = (o: Opts, key: string, fallback: number): number => (typeof o[key] === 'number' ? o[key] : fallback);
const bool = (o: Opts, key: string): boolean => o[key] === true;
/** A colour option: a palette name ("sidingA") or a CSS colour. */
const color = (o: Opts, key: string, fallback?: string): string | undefined => {
  const v = o[key];
  if (typeof v !== 'string') return fallback;
  const named = (PALETTE as Record<string, unknown>)[v];
  return typeof named === 'string' ? named : v;
};
/** The colour options that are set, by name (builders take their own defaults for the rest). */
const colors = <K extends string>(o: Opts, ...keys: K[]): Partial<Record<K, string>> => {
  const out: Partial<Record<K, string>> = {};
  for (const key of keys) {
    const c = color(o, key);
    if (c) out[key] = c;
  }
  return out;
};
/** `{ key: v }`, or nothing when `v` is unset. */
const maybe = <K extends string, V>(key: K, v: V | undefined): { [P in K]?: V } =>
  v === undefined ? {} : ({ [key]: v } as { [P in K]?: V });
const nums = (o: Opts, key: string): number[] => (Array.isArray(o[key]) ? o[key].filter((n) => typeof n === 'number') : []);
const strs = <T extends string>(o: Opts, key: string): T[] | undefined =>
  Array.isArray(o[key]) ? (o[key].filter((s) => typeof s === 'string') as T[]) : undefined;

/** Poles along x (one prop per tile), with wires to a pole another tile owns (`link`). */
function powerLine(k: BuildKit, p: Placed): THREE.Object3D {
  const g = new THREE.Group();
  const xs = nums(p.o, 'poles');
  const poles = xs.map((x) => powerPole(k, x, p.z));
  const link = typeof p.o.link === 'number' ? powerPole(k, p.o.link, p.z) : null;
  poles.forEach((pole, i) => {
    g.add(pole.group);
    const prev = i > 0 ? poles[i - 1] : link;
    if (prev) g.add(wires(k, prev, pole, 0.9));
  });
  // Only its insulators were needed: the other tile draws that pole (materials are the kit's, kept).
  link?.group.traverse((m) => {
    if (m instanceof THREE.Mesh) m.geometry.dispose();
  });
  return g;
}

type Builder = (k: BuildKit, p: Placed) => THREE.Object3D;

/** Builds each prop kind with the game's builders (BUILD_PLAN §5.3); options as in `content/maps/`. */
const BUILDERS: Record<PropKind, Builder> = {
  house: (k, { x, z, rot, o }) =>
    (bool(o, 'enterable') && !bool(o, 'ruined') ? enterableHouse : house)(k, x, z, rot, {
      w: num(o, 'w', 7),
      d: num(o, 'd', 6),
      ...colors(o, 'wall', 'roof'),
      porch: bool(o, 'porch'),
      ruined: bool(o, 'ruined'),
      chimney: o.chimney !== false,
      enterable: bool(o, 'enterable'),
      doorX: num(o, 'doorX', 0),
      ...maybe('windows', strs<WindowState>(o, 'windows')),
    }),
  shop: (k, { x, z, rot, o }) =>
    shop(k, x, z, rot, {
      w: num(o, 'w', 10),
      d: num(o, 'd', 8),
      h: num(o, 'h', 4),
      ...colors(o, 'wall', 'awning'),
      airCon: bool(o, 'airCon'),
    }),
  fence: (k, { x, z, rot, o }) => woodFence(k, x, z, num(o, 'len', 6), rot, bool(o, 'broken')),
  'power-line': powerLine,
  car: (k, { x, z, rot, o }) =>
    car(k, x, z, rot, color(o, 'color'), { trunkOpen: bool(o, 'trunkOpen'), flatTire: bool(o, 'flatTire'), rust: bool(o, 'rust') }),
  crate: (k, { x, z, rot, o }) => crate(k, x, z, num(o, 'y', 0), num(o, 'size', 0.8), rot),
  barrel: (k, { x, z, o }) => barrel(k, x, z, color(o, 'color'), bool(o, 'tipped')),
  tire: (k, { x, z }) => tire(k, x, z),
  trash: (k, { x, z, o }) => trash(k, x, z, num(o, 'n', 3)),
  debris: (k, { x, z, o, scale }) => debris(k, x, z, num(o, 'n', 6), num(o, 'spread', 1.5) * scale),
  sandbags: (k, { x, z, rot, o }) => sandbags(k, x, z, num(o, 'len', 2), rot),
  'lamp-post': (k, { x, z, rot }) => lampPost(k, x, z, rot),
  slab: (k, { x, z, rot, o }) => {
    const m = slab(k, x, z, num(o, 'w', 1), num(o, 'd', 1), color(o, 'color') ?? PALETTE.concrete2, num(o, 'y', 0.02), rot);
    m.userData.noGrass = { hw: num(o, 'w', 1) / 2, hd: num(o, 'd', 1) / 2 }; // B30: yards and paths stay bare
    return m;
  },
  pine: (k, { x, z, scale }) => pine(k, x, z, scale),
  broadleaf: (k, { x, z, scale }) => broadleaf(k, x, z, scale),
  'dead-tree': (k, { x, z, scale }) => deadTree(k, x, z, scale),
  bush: (k, { x, z, scale }) => bush(k, x, z, scale),
  rock: (k, { x, z, scale }) => rock(k, x, z, scale),
  'rain-tank': (k, { x, z }) => rainTank(k, x, z),
  woodpile: (k, { x, z, rot }) => woodpile(k, x, z, rot),
  'gas-canopy': (k, { x, z, rot }) => gasCanopy(k, x, z, rot),
  'road-sign': (k, { x, z, rot, o }) => roadSign(k, x, z, rot, color(o, 'color')),
  clinic: (k, { x, z, rot, o }) => clinic(k, x, z, rot, { w: num(o, 'w', 14), d: num(o, 'd', 10) }),
  barn: (k, { x, z, rot, o }) => barn(k, x, z, rot, { w: num(o, 'w', 10), d: num(o, 'd', 8), ...maybe('wall', color(o, 'wall')) }),
  'hay-bale': (k, { x, z, rot }) => hayBale(k, x, z, rot),
  tent: (k, { x, z, rot, o }) => tent(k, x, z, rot, color(o, 'color')),
  'picnic-table': (k, { x, z, rot }) => picnicTable(k, x, z, rot),
  'fire-pit': (k, { x, z }) => firePit(k, x, z),
  'relay-mast': (k, { x, z, rot }) => relayMast(k, x, z, rot),
  transformer: (k, { x, z, rot }) => transformer(k, x, z, rot),
  'water-tower': (k, { x, z }) => waterTower(k, x, z),
  reeds: (k, { x, z, scale }) => reeds(k, x, z, scale),
  lighthouse: (k, { x, z, rot }) => lighthouse(k, x, z, rot),
  wreck: (k, { x, z, rot }) => wreck(k, x, z, rot),
  container: (k, { x, z, rot, o }) => container(k, x, z, rot, color(o, 'color'), num(o, 'tilt', 0)),
  site: (k, { x, z, rot, o }) => {
    const plan = planOf(o);
    return plan ? siteBuilding(k, x, z, rot, plan, colors(o, 'wall', 'trim')) : new THREE.Group();
  },
  slipway: (k, { x, z, rot, o }) => slipway(k, x, z, rot, nums(o, 'pts'), nums(o, 'cradle'), num(o, 'deck', 1), num(o, 'crane', 0)),
  'boat-shed': (k, { x, z, rot }) => boatShed(k, x, z, rot),
  mailbox: (k, { x, z, rot }) => mailbox(k, x, z, rot),
  'garden-bed': (k, { x, z, rot, o }) => gardenBed(k, x, z, rot, num(o, 'len', 3)),
  shed: (k, { x, z, rot }) => shed(k, x, z, rot),
  'utility-van': (k, { x, z, rot }) => utilityVan(k, x, z, rot),
};

/**
 * Builds one placed prop. The kit is reseeded from the prop's own seed first, so a prop comes out
 * the same whether it's built for colliders (main thread) or for drawing (the tile worker).
 */
export function buildProp(k: BuildKit, p: Placed): THREE.Object3D {
  k.reseed(p.seed);
  return BUILDERS[p.kind](k, p);
}
