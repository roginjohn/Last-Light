import * as THREE from 'three';
import { box, type BuildKit } from '../../assets/kit';
import { PALETTE as P } from '../../assets/palette';
import type { DeckDef } from '../../content/schemas';
import { PARAPET, type Decks } from '../../world/decks';
import type { WorldMap } from '../../world/map';

const STOREY = 3;

/**
 * A deck's model (B52): the block under it (facade by kind: a city block's windows, a parking deck's
 * open levels), its top, its parapets and its stairs, in world coordinates. An upper floor (`floor`)
 * has a roof on pillars over it, cut away while Rook is under it (B30's cut-away).
 */
export function deckModel(k: BuildKit, map: WorldMap, d: DeckDef): THREE.Group {
  const decks = map.decks;
  const g = new THREE.Group();
  g.name = `deck:${d.id}`;
  k.reseed(`${map.def.seed}/deck/${d.id}`);
  const top = decks.top(d);
  const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => map.height(d.x + (sx * d.w) / 2, d.z + (sz * d.d) / 2)));
  const base = Math.min(...corners) - 0.5;
  const garage = d.kind === 'garage';
  const wall = garage ? P.concreteD : k.pick([P.sidingA, P.sidingB, P.concrete2, P.sidingD]);
  const tall = top - 0.2 - base;
  g.add(at(k.mesh(box(d.w, tall, d.d), wall), d.x, base + tall / 2, d.z));
  g.add(at(k.mesh(box(d.w + 0.1, 0.2, d.d + 0.1), garage ? P.asphalt : P.concrete, { castShadow: false }), d.x, top - 0.1, d.z));
  facade(k, g, d, base, top, garage);
  for (const w of decks.walls())
    if (w.deck === d.id && !w.rail) g.add(at(k.mesh(box(w.hw * 2, PARAPET, w.hd * 2), P.concrete2), w.x, top + PARAPET / 2, w.z));
  for (const s of decks.stairs) if (s.deck === d.id) g.add(stair(k, map, s, top));
  if (d.kind === 'floor') g.add(loftRoof(k, d, top));
  return g;
}

const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T => {
  o.position.set(x, y, z);
  return o;
};

/** Window bands on a block, or a parking deck's open levels, one per storey, on all four sides. */
function facade(k: BuildKit, g: THREE.Group, d: DeckDef, base: number, top: number, garage: boolean): void {
  const ground = base + 0.5;
  const levels = Math.max(1, Math.floor((top - ground) / STOREY));
  for (let i = 0; i < levels; i++) {
    const y = ground + i * STOREY + (garage ? 1.6 : 1.7);
    const h = garage ? 1.4 : 1.1;
    const color = garage ? P.asphaltD : P.glass;
    g.add(at(k.mesh(box(d.w - 1.2, h, 0.08), color, { castShadow: false }), d.x, y, d.z - d.d / 2 - 0.04));
    g.add(at(k.mesh(box(d.w - 1.2, h, 0.08), color, { castShadow: false }), d.x, y, d.z + d.d / 2 + 0.04));
    g.add(at(k.mesh(box(0.08, h, d.d - 1.2), color, { castShadow: false }), d.x - d.w / 2 - 0.04, y, d.z));
    g.add(at(k.mesh(box(0.08, h, d.d - 1.2), color, { castShadow: false }), d.x + d.w / 2 + 0.04, y, d.z));
  }
}

/** A straight stair down from the deck: a sloped flight, its railings and a post at the foot. */
function stair(k: BuildKit, map: WorldMap, s: Decks['stairs'][number], top: number): THREE.Group {
  const g = new THREE.Group();
  const footX = s.dx !== 0 ? s.edge + s.dx * s.len : (s.x0 + s.x1) / 2,
    footZ = s.dz !== 0 ? s.edge + s.dz * s.len : (s.z0 + s.z1) / 2;
  const foot = map.height(footX, footZ);
  const rise = top - foot;
  const run = Math.hypot(s.len, rise);
  const wide = s.dx !== 0 ? s.z1 - s.z0 : s.x1 - s.x0;
  const cx = (s.x0 + s.x1) / 2,
    cz = (s.z0 + s.z1) / 2;
  const tilt = Math.atan2(rise, s.len);
  const flight = new THREE.Group();
  flight.position.set(cx, (top + foot) / 2, cz);
  // Lay the flight along +x, then turn it to run down the stair's way.
  flight.rotation.y = Math.atan2(-s.dz, s.dx);
  const slab = k.mesh(box(run, 0.25, wide), P.concrete);
  slab.rotation.z = -tilt;
  flight.add(slab);
  const steps = Math.max(3, Math.round(rise / 0.3));
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const step = k.mesh(box(s.len / steps, 0.12, wide), P.concrete2, { castShadow: false });
    step.position.set(-s.len / 2 + t * s.len, rise / 2 - t * rise + 0.08, 0);
    flight.add(step);
  }
  for (const side of [-1, 1]) {
    const rail = k.mesh(box(run, 0.08, 0.08), P.rust);
    rail.rotation.z = -tilt;
    rail.position.set(0, PARAPET, (side * wide) / 2);
    flight.add(rail);
    const post = k.mesh(box(0.08, PARAPET, 0.08), P.rust);
    post.position.set(s.len / 2 - 0.1, -rise / 2 + PARAPET / 2, (side * wide) / 2);
    flight.add(post);
  }
  g.add(flight);
  return g;
}

/** An upper floor's roof on four pillars, cut away while Rook stands under it. */
function loftRoof(k: BuildKit, d: DeckDef, top: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(d.x, 0, d.z);
  const roof = new THREE.Group();
  roof.userData.cutaway = { hw: d.w / 2, hd: d.d / 2 };
  roof.add(at(k.mesh(box(d.w + 0.6, 0.3, d.d + 0.6), P.roofGrey), 0, top + STOREY, 0));
  g.add(roof);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      g.add(at(k.mesh(box(0.35, STOREY, 0.35), P.concreteD), (sx * (d.w - 0.4)) / 2, top + STOREY / 2, (sz * (d.d - 0.4)) / 2));
  return g;
}
