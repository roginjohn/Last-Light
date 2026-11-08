/**
 * Typed event bus (BUILD_PLAN.md §3.3). Events carry facts outward ("WallBreached") so HUD, audio and
 * VFX can react without reading simulation internals. Features add their events by augmenting
 * `GameEventMap`:
 *
 *   declare module '../../core/events' { interface GameEventMap { 'combat/hit': { target: number } } }
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface GameEventMap {}

type Handler<P> = (payload: P) => void;

export class EventBus<M extends object = GameEventMap> {
  private handlers = new Map<keyof M, Set<Handler<never>>>();

  on<K extends keyof M>(type: K, handler: Handler<M[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => this.off(type, handler);
  }

  off<K extends keyof M>(type: K, handler: Handler<M[K]>): void {
    this.handlers.get(type)?.delete(handler as Handler<never>);
  }

  /**
   * Calls every handler; one failing handler never stops the others. Doesn't copy the handler set,
   * so hot events (combat hits) don't allocate. Handlers may unsubscribe themselves while running.
   */
  emit<K extends keyof M>(type: K, payload: M[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const h of set) {
      try {
        (h as Handler<M[K]>)(payload);
      } catch (err) {
        console.error(`[events] handler for "${String(type)}" failed`, err);
      }
    }
  }

  listenerCount(type: keyof M): number {
    return this.handlers.get(type)?.size ?? 0;
  }
}
