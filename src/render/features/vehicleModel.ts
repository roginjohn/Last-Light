import type * as THREE from 'three';
import { armoredTruck, boatUpgrades, decal, trawler, van } from '../../assets/builders/bigVehicles';
import { bicycle, motorbike, motorboat, pickupTruck, raft, rowboat, trailer, type FilledSlots } from '../../assets/builders/vehicles';
import type { BuildKit } from '../../assets/kit';
import type { Vehicle } from '../../content/schemas';

type Model = Vehicle['model'];
type Build = (k: BuildKit, filled: FilledSlots, paint?: string) => THREE.Group;

const MODELS: Record<Model, Build> = {
  bicycle,
  motorbike,
  pickup: pickupTruck,
  trailer,
  raft,
  rowboat,
  motorboat,
  van,
  'armored-truck': armoredTruck,
  trawler,
};

/** Where a model's decal goes (length, width, height of the band) and its boat upgrades (length, width, deck); none: it takes neither. */
const FIT: Partial<Record<Model, { decal?: [number, number, number]; boat?: [number, number, number] }>> = {
  pickup: { decal: [4.4, 1.9, 0.95] },
  van: { decal: [4.2, 2.0, 1.25] },
  'armored-truck': { decal: [4.8, 2.3, 1.35] },
  trailer: { decal: [2.0, 1.6, 0.74] },
  rowboat: { decal: [3.0, 1.3, 0.3], boat: [3.6, 1.4, 0.45] },
  motorboat: { decal: [3.8, 1.66, 0.35], boat: [4.6, 1.8, 0.55] },
  trawler: { decal: [9.0, 3.4, 0.55] },
};

/**
 * A vehicle's model (B34–B49): its parts as fitted, in its paint (left out: as it came), with its
 * decal and, on a small boat, the B49 upgrades (sail, plating, hook). Built along +x.
 */
export function vehicleModel(k: BuildKit, model: Model, filled: FilledSlots, paint?: string, decalId?: string): THREE.Group {
  const g = MODELS[model](k, filled, paint);
  const fit = FIT[model];
  if (fit?.boat) boatUpgrades(k, g, filled, ...fit.boat);
  if (fit?.decal && decalId) decal(k, g, decalId, ...fit.decal);
  return g;
}
