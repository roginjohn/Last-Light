/** The field notes (B65), by id: the order they're listed in the Journal is the order they were shown. */
const HINT_IDS = ['stamina', 'hunger', 'thirst', 'weapon', 'brute', 'scout'] as const;
export type HintId = (typeof HINT_IDS)[number];

/** At most one hint every this many seconds; each stays on screen this long. */
export const HINT_GAP = 90;
export const HINT_SHOW = 12;

/**
 * The hint queue (B65): a hint is asked for when its moment comes; it shows at once if the last one
 * was at least `HINT_GAP` seconds ago, otherwise it waits its turn. Each shows once a game. Pure:
 * the live wiring feeds it time and requests and shows what it returns.
 */
export class HintQueue {
  private readonly shown = new Set<HintId>();
  private readonly waiting: HintId[] = [];
  private last = -Infinity;

  constructor(seen: readonly string[] = []) {
    for (const id of seen) if ((HINT_IDS as readonly string[]).includes(id)) this.shown.add(id as HintId);
  }

  /** Something happened that this hint is for. */
  ask(id: HintId): void {
    if (!this.shown.has(id) && !this.waiting.includes(id)) this.waiting.push(id);
  }

  /** The hint to show now, if one may: it counts as shown from here. */
  next(now: number): HintId | null {
    if (now - this.last < HINT_GAP) return null;
    const id = this.waiting.shift();
    if (!id) return null;
    this.shown.add(id);
    this.last = now;
    return id;
  }

  has(id: HintId): boolean {
    return this.shown.has(id);
  }
}
