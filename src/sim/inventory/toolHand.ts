/**
 * A tool in Rook's hand (B63): picked from the quickbar or the inventory, it stays there until he
 * picks a weapon, swaps, swings (the swing count moves on) or no longer carries it.
 */
export class ToolHand {
  private id = '';
  private swing = 0;

  constructor(
    /** Whether an item is a tool he can hold (it has a grip, isn't a weapon, isn't the off-hand light). */
    readonly holdable: (id: string) => boolean,
    private readonly carried: (id: string) => boolean,
    private readonly swings: () => number,
  ) {}

  /** The tool in his hand now ("" for none). */
  current(): string {
    return this.id && this.carried(this.id) && this.swings() === this.swing ? this.id : '';
  }

  pick(id: string): void {
    this.id = id;
    this.swing = this.swings();
  }

  /** Puts the tool away; returns whether one was in his hand. */
  drop(): boolean {
    const had = this.current() !== '';
    this.id = '';
    return had;
  }

  /** Picking the tool in his hand puts it away; any other goes into his hand. Always a change. */
  toggle(id: string): true {
    if (this.current() === id) this.drop();
    else this.pick(id);
    return true;
  }
}
