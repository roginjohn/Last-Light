/** Procedural asset builders (BUILD_PLAN.md §5.3). Import from here, not from individual files. */
export { BuildKit } from './kit';
export { PALETTE } from './palette';
export { terrain, slab, road, grassField } from './builders/ground';
export { pine, broadleaf, deadTree, bush, rock, spentNode, mud } from './builders/vegetation';
export { crate, barrel, rainTank, woodpile, tire, sandbags, debris, trash, lampPost, powerPole, wires, car } from './builders/props';
export { house, enterableHouse, shop, woodFence, type WindowState } from './builders/buildings';
export {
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
} from './builders/places';
export { reeds, lighthouse, wreck, container } from './builders/coast';
export { slipway, boatShed } from './builders/yard';
export { siteBuilding } from './builders/sites';
export { attachItem, character, JOINT_NAMES, rigJoints, type CharacterKind, type CharacterRig } from './builders/characters';
export { crowbar } from './builders/items';
export {
  barricade,
  barricadeRubble,
  backpack,
  workbench,
  sawhorse,
  kitchen,
  radioBench,
  garageLift,
  dockSlip,
  bunk,
  supplyCrate,
  smoker,
  gardenBed,
  fishingRod,
} from './builders/structures';
export { generator, solarPanel, batteryBank, floodlight, spikeStrip, barbedWire, tripwire, FLOODLIGHT_HEIGHT } from './builders/power';
