/** Read-only lookup of content entries by id, in a stable (sorted by id) order. */
export class Registry<T extends { id: string }> {
  private readonly byId: ReadonlyMap<string, T>;
  readonly all: readonly T[];

  constructor(
    readonly kind: string,
    entries: readonly T[],
  ) {
    this.all = [...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    this.byId = new Map(this.all.map((e) => [e.id, e]));
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  /** Throws on an unknown id: content references are checked in CI, so a miss is a bug. */
  get(id: string): T {
    const e = this.byId.get(id);
    if (!e) throw new Error(`Unknown ${this.kind} "${id}"`);
    return e;
  }

  get size(): number {
    return this.all.length;
  }
}
