/**
 * Command queue (BUILD_PLAN.md §3.3). Input and UI never change the simulation directly; they
 * enqueue commands that systems consume on the next tick. This keeps the sim deterministic and
 * makes networked co-op possible later. Features add commands by augmenting `GameCommandMap`.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface GameCommandMap {}

export type Command<M extends object = GameCommandMap> = { [K in keyof M]: { type: K; payload: M[K] } }[keyof M];

export class CommandQueue<M extends object = GameCommandMap> {
  private pending: Command<M>[] = [];

  push<K extends keyof M>(type: K, payload: M[K]): void {
    this.pending.push({ type, payload } as Command<M>);
  }

  /** Returns and clears all commands queued since the last drain (called once per sim tick). */
  drain(): Command<M>[] {
    const out = this.pending;
    this.pending = [];
    return out;
  }

  get size(): number {
    return this.pending.length;
  }
}
