/**
 * Moving bodies (Rook, zombies) in a uniform spatial hash, rebuilt every tick (BUILD_PLAN.md §5.4).
 * Combat sweeps query it for swing targets; crowd separation (B09) will too. Queries reuse one
 * result array, so a hit never allocates.
 */
const CELL = 2;
const SPAN = 8192;
const key = (cx: number, cz: number) => (cz + SPAN / 2) * SPAN + (cx + SPAN / 2);

export class AgentGrid {
  private readonly cells = new Map<number, number[]>();
  private readonly used: number[][] = [];
  private readonly spare: number[][] = [];
  private readonly result: number[] = [];

  clear(): void {
    for (const list of this.used) {
      list.length = 0;
      this.spare.push(list);
    }
    this.used.length = 0;
    this.cells.clear();
  }

  insert(eid: number, x: number, z: number): void {
    const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
    let list = this.cells.get(k);
    if (!list) {
      list = this.spare.pop() ?? [];
      this.used.push(list);
      this.cells.set(k, list);
    }
    list.push(eid);
  }

  /**
   * Entities whose cell touches the square around (x, z) with half-size r. Candidates only: the
   * caller checks exact distances. The returned array is reused by the next query.
   */
  query(x: number, z: number, r: number): readonly number[] {
    const out = this.result;
    out.length = 0;
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        const list = this.cells.get(key(cx, cz));
        if (list) for (const e of list) out.push(e);
      }
    }
    return out;
  }
}
