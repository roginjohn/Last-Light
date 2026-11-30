import { checkMaps } from '../content/validateWorld';
import { mapTiles } from '../content/assemble';
import type { KitProp, MapDef, PropKind } from '../content/schemas';

/** Snaps editor positions to half a metre (doors and sites line up with the 1 m world checks on .5). */
const snap = (v: number): number => Math.round(v * 2) / 2;

/**
 * The map editor's working copy of a map (B31, dev only): paint kits onto the layout, and place,
 * move and remove the props in a kit's template. Hand-placed tiles stay as they are. `json()` is
 * the file to save over `src/content/maps/<map>.json`; `issues()` runs the content checks on it.
 */
export class MapDraft {
  readonly def: MapDef;

  constructor(def: MapDef) {
    this.def = structuredClone(def);
    while (this.def.layout.length < this.def.rows) this.def.layout.push('');
    this.def.layout = this.def.layout.map((line) => line.padEnd(this.def.cols, '-'));
  }

  /** Tiles placed by hand (`tiles`) can't be painted over. */
  isHand(col: number, row: number): boolean {
    return this.def.tiles.some((t) => t.col === col && t.row === row);
  }

  /** The kit at a cell (hand tiles included), or undefined off the map. */
  kitAt(col: number, row: number): string | undefined {
    return mapTiles(this.def).find((t) => t.col === col && t.row === row)?.kit;
  }

  /** Paints a kit onto a layout cell; false for hand tiles, cells off the map and unknown kits. */
  paint(col: number, row: number, kit: string): boolean {
    if (col < 0 || row < 0 || col >= this.def.cols || row >= this.def.rows || this.isHand(col, row)) return false;
    if (!this.def.kits.some((k) => k.id === kit)) return false;
    const ch = this.charFor(kit);
    const line = this.def.layout[row] ?? '';
    this.def.layout[row] = line.slice(0, col) + ch + line.slice(col + 1);
    return true;
  }

  /** The legend character for a kit, adding one if the kit has none yet. */
  private charFor(kit: string): string {
    const found = Object.entries(this.def.legend).find(([, k]) => k === kit)?.[0];
    if (found) return found;
    const free = [...'abcdeghijklmnopqrstuvwxyzBDEIJLNORUVXYZ0123456789'].find((c) => !(c in this.def.legend));
    if (!free) throw new Error('no legend characters left');
    this.def.legend[free] = kit;
    return free;
  }

  props(kit: string): KitProp[] {
    return this.kit(kit).props;
  }

  /** Adds a prop to a kit's template at tile-local (x, z); returns its index. */
  addProp(kit: string, kind: PropKind, x: number, z: number): number {
    const props = this.kit(kit).props;
    props.push({ kind, x: this.clamp(x), z: this.clamp(z), rot: 0, scale: 1, o: {}, chance: 1, wet: false });
    return props.length - 1;
  }

  moveProp(kit: string, i: number, x: number, z: number): void {
    const p = this.kit(kit).props[i];
    if (!p) return;
    p.x = this.clamp(x);
    p.z = this.clamp(z);
  }

  /** Turns a prop a quarter turn. */
  turnProp(kit: string, i: number): void {
    const p = this.kit(kit).props[i];
    if (p) p.rot = Math.round(((p.rot + Math.PI / 2) % (Math.PI * 2)) * 1e4) / 1e4;
  }

  removeProp(kit: string, i: number): void {
    this.kit(kit).props.splice(i, 1);
  }

  /** The content checks on the draft, as lines. */
  issues(): string[] {
    const out: { file: string; where: string; message: string }[] = [];
    checkMaps([{ file: 'maps/draft.json', index: 0, entry: this.def }], undefined, out);
    return out.map((i) => `${i.where}: ${i.message}`);
  }

  /** The map file, formatted like the others. */
  json(): string {
    return `${JSON.stringify([this.def], null, 2)}\n`;
  }

  private kit(id: string): MapDef['kits'][number] {
    const k = this.def.kits.find((x) => x.id === id);
    if (!k) throw new Error(`unknown kit "${id}"`);
    return k;
  }

  private clamp(v: number): number {
    return Math.min(this.def.tileSize - 0.5, Math.max(0, snap(v)));
  }
}
